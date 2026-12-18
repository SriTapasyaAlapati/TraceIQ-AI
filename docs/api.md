# HTTP reference
Send JSON under /api. A successful request returns JSON. Errors usually return {"error":"Invalid input. Check field formats and limits."}. Expect 400 for schema errors, 401 for bad credentials, 404 for unknown or foreign resources, 409 for duplicates or busy projects, 413 above 128 KiB, 429 for bursts and 500 for unexpected failures. Use same-origin requests. No cross-origin grants.

- POST /auth/register or /auth/login with {"email":"student@example.org","password":"replace-this-example"}. Returns {email,token}. Use Authorization Bearer followed by the JWT on project calls. Eight-hour expiry.
- GET /projects lists owned summaries. POST /projects with {"name":"Lab","window":30,"threshold":250} returns 201 with {_id,key}. Window 1–300 seconds, threshold 1–60000 ms. Name trimmed to 1–60 characters.
- Under /projects/{id}, PATCH with a subset of settings or {"rotate":true}. DELETE removes the project. GET /overview?minutes=15 accepts 1–1440 and returns {summary,series,services,traces,edges,ranked,runs,evaluation,limited}. GET /traces/{traceId} returns a trace and ordered spans. Browser filters and pagination operate over the overview.
- POST /projects/{id}/simulations with {"scenario":"slow-db","count":20,"rps":4,"seconds":30,"latency":500,"failure":100} returns 202 with run metadata. Only scenario is required. Limits in order are 1–200, 1–10, 1–120, 10–1500 and 0–100. Use benchmark with defaults for model generation. POST /projects/{id}/stop stops scheduling.
- POST /ingest/spans with X-API-Key and one span, or /ingest/spans/batch with 1–100 spans. Returns {"inserted":1} for one new record and zero for an exact retry. Use nonzero lowercase hex IDs and epoch milliseconds. End and success are derived from start + duration and code below 400. Supply only safe route templates. Extra fields rejected.

```json
{"traceId":"123456789abcdef0123456789abcdef0","spanId":"123456789abcdef0","parentSpanId":null,"service":"store","operation":"/item/:id","method":"GET","start":1800000000000,"duration":12.4,"code":200,"timeout":false}
```

## Instrument an Express app
Use a current start time for hand tests. Mount before routes. Export directly to the collector or nginx origin. Never forward the project key to downstream apps.
```js
import {tracing} from './sdk/index.js'
const sdk = tracing({service:'store',url:'http://127.0.0.1:4000',key:process.env.TRACE_KEY})
app.use(sdk.middleware)
app.get('/item/:id',async (req,res)=>{
  const item = await sdk.nested('database','catalog.findOne',()=>catalog.findOne({sku:req.params.id}))
  const availability = await fetch(stockUrl,{headers:sdk.headers()})
  res.json({item,available:availability.ok})
})
```
This SDK reads W3C traceparent version 00, emits sampled 01 and instruments incoming routes plus explicit nested calls. It omits tracestate, sampling policy, OTLP and automatic outbound hooks. The demo uses a separate internal credential to route authorized runs. Health probes use GET /health directly on application services. Internal FastAPI routes require X-Internal except health. POST /train accepts project, train and validation arrays. POST /predict accepts project and rows. GET /models and GET or DELETE /models/{project} manage project bundles. See ml/main.py for the ordered schema. Never expose these endpoints publicly.

## Detector fields
Newly trained service metadata includes detector = hybrid and latencyLimit in milliseconds. Predict returns raw, cutoff, anomaly, strength and reason. A hybrid alert has strength 1 and a reason of timeout, error, severe slowdown or unusual slowdown, in priority order. A clear result has strength 0 and a null reason. Missing models return warming up. Older bundles without latencyLimit keep continuous strength and the raw-score decision.

For compatibility, evaluation.forest and results[].forest still carry the active detector metrics and decision. Inspect results[].ranked[].detector to identify hybrid results. Settings threshold applies to the fixed comparison only.
