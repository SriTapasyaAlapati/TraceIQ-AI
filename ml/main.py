import os, secrets, time
from pathlib import Path
from datetime import datetime, timezone
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import IsolationForest
from fastapi import FastAPI, Header, HTTPException, Depends
from pydantic import BaseModel, Field
from typing import Annotated

root = Path('models')
root.mkdir(exist_ok=True)
schema = ['mean', 'p95', 'errors', 'timeouts', 'rate', 'std', 'self']
minimum = int(os.getenv('MIN_WINDOWS', '20'))
token = os.environ['INTERNAL']
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
Project = Annotated[str, Field(pattern='^[0-9a-f]{24}$')]

def auth(x_internal: str = Header('')):
    if not token or not secrets.compare_digest(token, x_internal):
        raise HTTPException(403)

private = [Depends(auth)]

class Training(BaseModel):
    project: Project
    train: list[dict]
    validation: list[dict]

class Batch(BaseModel):
    project: Project
    rows: list[dict]

def now():
    return datetime.now(timezone.utc).isoformat()

def path(project):
    return root / (project + '.joblib')

cache = {}

def latency_limit(healthy):
    # Median absolute deviation resists occasional slow healthy requests.
    median = float(healthy.median())
    sigma = 1.4826 * float((healthy - median).abs().median())
    return median + max(4 * sigma, median * .5, 10.)

def decision(row, raw, info):
    unusual = raw < info['cutoff']
    if 'latencyLimit' not in info:
        return 'forest' if unusual else None
    if row['timeouts'] > 0:
        return 'timeout'
    if row['errors'] > 0:
        return 'error'
    # Forest scores saturate beyond the range of the training data.
    if row['p95'] > 2 * info['latencyLimit']:
        return 'severe slowdown'
    if unusual and row['p95'] > info['latencyLimit']:
        return 'unusual slowdown'
    return None

def load(project):
    file = path(project)
    if not file.exists():
        return {}
    stamp = file.stat().st_mtime_ns
    if cache.get(project, (None,))[0] != stamp:
        cache[project] = stamp, joblib.load(file)
    return cache[project][1]

@app.get('/health')
def health():
    return {'ok': True}

@app.post('/train', dependencies=private)
def train(data: Training):
    models = {}
    frame, val = pd.DataFrame(data.train), pd.DataFrame(data.validation)
    if frame.empty or val.empty:
        raise HTTPException(422)
    for service, group in frame.groupby('service'):
        valid = val[val.service == service]
        if len(group) < minimum or len(valid) < 4:
            continue
        model = IsolationForest(n_estimators=100, contamination='auto', random_state=42)
        model.fit(group[schema])
        scores = model.score_samples(valid[schema])
        models[service] = (model, dict(version=now(), schema=schema, samples=len(group),
            validation=len(valid), cutoff=float(np.quantile(scores, .05)),
            detector='hybrid', latencyLimit=latency_limit(group['p95']),
            center=float(np.median(model.score_samples(group[schema]))),
            baseline=float(group['self'].mean())))
    if not models:
        raise HTTPException(422)
    tmp = root / f'{time.time_ns()}.tmp'
    joblib.dump(models, tmp)
    tmp.replace(path(data.project))
    return metadata(data.project)

@app.get('/models', dependencies=private)
def projects():
    return [p.stem for p in root.glob('*.joblib')]

@app.get('/models/{project}', dependencies=private)
def metadata(project: Project):
    return {k: v[1] for k,v in load(project).items()}

@app.delete('/models/{project}', dependencies=private)
def remove(project: Project):
    path(project).unlink(missing_ok=True)
    cache.pop(project, None)
    return {'ok': True}

@app.post('/predict', dependencies=private)
def predict(data: Batch):
    models = load(data.project)
    output = []
    for row in data.rows:
        service = row['service']
        if service not in models:
            output.append(dict(**row, status='warming up'))
            continue
        model, info = models[service]
        raw = float(model.score_samples(pd.DataFrame([row])[schema])[0])
        strength = float(np.clip((info['center'] - raw) / max(.02, info['center'] - info['cutoff']), 0, 1))
        reason = decision(row, raw, info)
        if 'latencyLimit' in info:
            strength = 1. if reason else 0.
        output.append({**row, **info, 'status':'ready', 'raw':raw, 'strength':strength,
                       'anomaly':reason is not None, 'reason':reason, 'analyzed':now()})
    return output
