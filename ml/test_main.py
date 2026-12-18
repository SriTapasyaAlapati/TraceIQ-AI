import os
os.environ.setdefault('INTERNAL','unit-test-only')
from fastapi.testclient import TestClient
from ml import main

client = TestClient(main.app)
headers = {'x-internal':main.token}
def test_private():
    assert client.get('/models').status_code == 403

def test_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setattr(main,'root',tmp_path)
    rows = [dict(service='db',**{k:i for k in main.schema}) for i in range(30)]
    project = 'b'*24
    data = dict(project=project,train=rows[:2],validation=rows[22:])
    assert client.post('/train',json=data,headers=headers).status_code == 422
    data['train']=rows[:22]
    assert client.post('/train',json=data,headers=headers).status_code == 200
    main.cache.clear()
    row = dict(reversed(list(rows[0].items())))
    result = client.post('/predict',json=dict(project=project,rows=[row,rows[0]]),headers=headers).json()
    assert result[0]['raw']==result[1]['raw']<0
    assert 0<=result[0]['strength']<=1


def test_hybrid_decisions():
    healthy = main.pd.Series([20.] * 19 + [400.])
    limit = main.latency_limit(healthy)
    assert limit == 30
    info = dict(cutoff=-.6, latencyLimit=limit)
    row = dict(errors=0, timeouts=0, p95=22)
    assert main.decision(row, -.7, info) is None
    assert main.decision(dict(row, p95=35), -.7, info) == 'unusual slowdown'
    assert main.decision(dict(row, p95=35), -.5, info) is None
    assert main.decision(dict(row, p95=70), -.5, info) == 'severe slowdown'
    assert main.decision(dict(row, errors=.2), -.5, info) == 'error'
    assert main.decision(dict(row, timeouts=.1), -.5, info) == 'timeout'
    assert main.decision(row, -.7, dict(cutoff=-.6)) == 'forest'
