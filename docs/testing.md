# Local verification
Windows, Node 22.14, MongoDB 8 service, Python 3.12. Dependencies installed via npm and pip. First combined start failed during Mongo selection. Increasing the startup allowance to 30 seconds and relaunching succeeded.

| Command | Observed |
|---|---|
| npm test | 12 passed across 3 files. Seven algorithm tests, four real Mongo API tests including register/login setup, one React interaction |
| .venv/Scripts/python.exe -m pytest ml -q | 3 passed after the hybrid update. Internal access denied, minimum fit size, persistence, reloading and feature order, robust limit, legacy scoring and hybrid decisions checked. Starlette emitted an AnyIO deprecation warning |
| npm run benchmark | Hybrid run completed 44 cohorts via HTTP with four spans per checkout, fresh model artifacts and saved predictions |
| npm run build | Passed. 2015 modules. React Flow client directive ignored and about 834 kB JS before compression. Consider route splitting |
| node smoke.js | Passed in headless Edge. Checked login, pagination, four spans, hybrid evidence and 16 evaluation rows. Saved nine screenshots |

Tests do not certify enterprise load, concurrent deletion, every browser, offline recovery, fresh Linux installation or Compose. Browser screenshots are evidence of rendering, not assertions about every field. See tests/, ml/test_main.py and smoke.js.

After running benchmark.js, node verify.js creates a temporary project under that local test account. The live check passed rotation, old-key rejection, new-key validation, slow-db simulation, stop after seven requests, three discovered edges, database ranked first, four spans in a 548.6 ms trace, deletion and a subsequent 404.

## Hybrid verification
Run the Python suite with the project interpreter and run npm run build. The decision test covers normal jitter, a moderately slow window with and without a low forest score, a severe slowdown, errors, timeouts and the legacy path. The paired replay compared the same feature rows across methods and checked that raw forest scores matched. See [evaluation](model-evaluation.md) for aggregate results.

For a manual check, create a disposable project, train once and look for Hybrid in Evaluation. Run failure and inspect the error reason under Anomalies before sending recovery. Compare the latest second with failed requests in Traces. A fresh benchmark replaces the project models and last report.

## Dashboard screenshots
[Overview](overview.png) | [Services](Services.png) | [Traces](Traces.png) | [Waterfall](waterfall.png) | [Dependencies](Dependencies.png) | [Anomalies](Anomalies.png) | [Simulator](Simulator.png) | [Evaluation](Evaluation.png) | [Settings](Settings.png)

The 18 December capture uses a separate demo account. The benchmark generated 164 checkouts, followed by a 20-request slow-db simulation to illustrate the database delay. Evaluation covers the 16 held-out groups only. The [saved report](evaluation.json) uses the hybrid detector.

## Refresh the evidence on Windows
With the local stack running and Edge installed, use a new PowerShell terminal in the repository root. These commands replace the saved JSON and screenshots. The custom login path keeps the default demo login intact. Keep both login files private.

```powershell
$env:TRACEIQ_LOGIN_FILE = "screenshots.local.json"
npm.cmd run benchmark
$env:TRACEIQ_CAPTURE_FAULT = "1"
node smoke.js
Remove-Item Env:TRACEIQ_CAPTURE_FAULT
node verify.js
Remove-Item Env:TRACEIQ_LOGIN_FILE
```

The optional capture flag adds one slow-db run. Leave it unset to recapture existing traffic. Review the measured values in the written report after each new run.
