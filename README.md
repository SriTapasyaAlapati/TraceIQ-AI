# TraceIQ AI
**Distributed application observability and performance analysis**

A checkout takes half a second. Was it the gateway, the order handler or something the handler waited for? TraceIQ collects timing from real HTTP services, reconstructs individual requests and compares local work with learned service baselines. Its goal is to narrow an investigation and show the evidence behind each suggestion.

![Hybrid demo after the slow database run](docs/overview.png)

## Features
- Trace each checkout across the gateway, order handler, database and payment service. Select a waterfall bar to inspect its duration, parent and HTTP status.
- Compare request volume, P95 latency, error rate and self time. Explore the dependency graph to identify affected callers.
- Generate normal traffic, heavy load, delays, failures, timeouts, spikes and recovery with the built-in simulator.
- Train a hybrid detector per service and compare it with a fixed threshold on held-out requests. Expand an alert to see the reason and ranking evidence.
- Keep projects separate with authenticated workspaces and rotating ingestion keys. Use the Node SDK to submit spans from another instrumented application.

## Architecture
```mermaid
flowchart LR
  UI[React dashboard] --> API[Express API and collector]
  API --> G[Gateway]
  G --> O[Order]
  O --> P[Payment]
  O --> DB[(MongoDB)]
  G -. spans .-> API
  O -. spans .-> API
  P -. spans .-> API
  API --> DB
  API --> ML[FastAPI hybrid detector]
  ML --> J[(Joblib files)]
```

## Technologies
React, Vite, React Router, Tailwind, Recharts and React Flow present observed services, filters, interactive waterfalls and rankings. Node uses Express 5, Mongoose, Zod, bcrypt and JWT. MongoDB stores spans and benchmark results. The FastAPI service uses pandas, NumPy and scikit-learn. Only the collector writes telemetry. Project ownership is derived from the signed user session. Public ingest keys select the project by SHA-256 digest. The internal demo has separate secret-based authorization.

## Setup and installation
Use Node 22, npm, Python 3.12 and a running MongoDB 8 instance on loopback. Use a single environment for all processes in Linux or WSL2. Run from the repository root. Generate the ignored .env once with `node setup.js` or copy .env.example and fill both empty values with separate random 32-byte secrets. The setup script refuses to overwrite an existing file.

```sh
npm ci
node setup.js
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-lock.txt
npm run dev
```
On Windows PowerShell use `npm.cmd` for npm if script execution is restricted. Replace the two Python lines with
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
```

## Run the application
On subsequent starts, make sure MongoDB is running and use `npm run dev` from the repository root. On Windows PowerShell use `npm.cmd run dev`.

Open http://127.0.0.1:5173 after API and Uvicorn startup. The local launcher starts API 4000, gateway 4001, order 4002, payment 4003, ML 8000 and Vite 5173. Use Ctrl+C to stop. If startup fails check MongoDB, free ports, and the first failing process. The launcher stops its siblings on exit. MONGO sets the database URI. MIN_WINDOWS controls the fit sample count per service (default 20, use positive integers). WEIGHTS gives three nonnegative comma-separated ranking weights with a positive latency term.

## Docker
With Docker Compose v2 and the same .env secrets, stop the local app and run `docker compose up --build`. Only loopback port 5173 is published. nginx serves the build and proxies /api. Internal services use Compose DNS, a dedicated Mongo database and persistent db and forest volumes. Wait for ML health before training. `docker compose down` preserves volumes. This configuration has not been run here.

## First investigation
1. Register with an email and an 8–72 byte password. Create a project. Save its ingestion key privately before dismissing it. The included demo connects automatically. Settings supports renaming, rotating the key and deleting data.
2. In Simulator send normal traffic, then slow-db with a 500 ms delay. Open the run's traces, choose a long request and click the database bar. Compare gateway duration with database self time. Explore Dependencies and click payment to see potential upstream impact.
3. Choose Evaluation → Train & evaluate. Follow progress under Simulator. This replaces project models with fresh demo models. A benchmark takes roughly a minute locally. Use 250 ms for the same fixed baseline as the saved hybrid run.
4. Try failure, high, slow-api, timeout, spikes and recovery separately. Stop prevents further scheduling. In-flight calls finish. Filter Traces by Failed even when no anomaly is flagged. Anomalies shows the latest observed second inside the selected range. The rest of the overview summarizes that range. Settings changes chart buckets and the next benchmark threshold.
5. For an independent experiment run `npm run benchmark` with the stack running. It creates a fresh local user and project and overwrites ignored demo.local.json and docs/evaluation.json. Keep these login credentials private. The committed report and screenshots show a hybrid benchmark and a follow-up slow-db simulation. Regenerate documentation when replacing evidence.

![Trace waterfall](docs/waterfall.png)

## Verification
`npm test` requires .env and MongoDB. It creates isolated random test accounts and removes its records. Run `.venv/bin/python -m pytest ml -q` or the Windows venv equivalent, then `npm run build`. With Edge installed and a completed CLI benchmark within 24 hours, `node smoke.js` signs in and captures screenshots. See [test report](docs/testing.md).

## How to read an alert
The hybrid detector learns a P95 limit for each service. A window triggers an alert if it contains an HTTP error or timeout, if P95 exceeds twice the limit, or if P95 exceeds the limit and the forest score falls below its validation cutoff. The live view uses the latest observed second. Settings controls the chart interval and the fixed rule for the next benchmark. The default fixed rule alerts above 250 ms P95 or above 5% errors.

Existing projects keep their previous detector until you run **Evaluation > Train & evaluate**. Use a separate project to preserve an earlier result. Expand a service in **Anomalies** to check the alert reason, P95 limit and raw forest score. The ranking score tells you which service to investigate first. It combines the alert flag, self-time share and change from baseline.

In the [saved hybrid run](docs/evaluation.json), Hybrid and Fixed both detected 10 faults and cleared 6 healthy windows. The injected service ranked first in 10/10 faults. The dashboard includes 20 additional slow-db requests after the 164 benchmark checkouts.

In three separate earlier paired runs (48 held-out windows), the hybrid detector caught all 30 faulty windows and flagged 1 of 18 healthy windows. The original forest missed 3 faults and raised 10 false alarms. The fixed rule caught all 30 faults with no false alarms. These results cover repeated demo scenarios on one machine.

[Method and results](docs/model-evaluation.md) | [Hybrid evaluation](docs/Evaluation.png) | [Screenshot guide](docs/testing.md#dashboard-screenshots)

![Hybrid detector with the database alert expanded](docs/Anomalies.png)

## AI development experience
Codex helped implement and test the project. The first benchmark exposed missed payment failures. Adding explicit error checks alongside the learned latency limits made the detector easier to explain and test.



1. Trace request context across asynchronous calls in `sdk/index.js`.
2. Review handling of missing parent spans and cycles in `server/analysis.js`.
3. Check the forest score direction and P95 alert boundaries in `ml/main.py`.
4. Test overlapping child spans and ranking weights in `tests/analysis.test.js`.

## Developer references
[API and SDK](docs/api.md) | [Database](docs/database.md) | [Verification](docs/testing.md)

## Boundaries and next steps
This laptop MVP observes only instrumented calls and synchronous parent-child relationships. Missing exports and clock skew can distort timelines. It cannot establish causality or recover asynchronous critical paths. Live views cap reads at 6,000 spans, page in memory and compute predictions on demand. No historical alert store, retention job, durable queue or multi-replica scheduler is included. Automatic training covers demo service names only. A model can miss failures or raise false alarms. Production would need representative data, larger validation samples, error budgets for noisy services, durable ingestion, sampling, indexed rollups, TLS, isolated secret management and horizontal load tests. Keep development ports private. Use a trusted local model directory because Joblib can execute code during loading.
