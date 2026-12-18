# Model evaluation

## How a trained service decides
Training uses 20 healthy windows by default. For each service, sort the durations within each window and take the value at position ceil(0.95 times count). With three or five requests this is the maximum. Now take the median of the training P95 values. MAD is the median distance from that median.

```text
m = median(training P95 values)
MAD = median(abs(training P95 - m))
limit = m + max(10 ms, 0.5 * m, 4 * 1.4826 * MAD)
cutoff = fifth percentile of 8 healthy validation forest scores
```
The 10 ms and 50% minimum margins reduce sensitivity to small changes. The multiplier 1.4826 puts MAD on a standard deviation scale for normally distributed values. These are engineering choices. They give no guarantee about false alarm rates.

## Worked example
Suppose the median is 20 ms and MAD is 1 ms. The largest margin is 10 ms, so the limit is 30 ms. With a forest cutoff of -0.55, apply the first matching rule below.

| Condition | Example | Result |
|---|---|---|
| Any timeout | A deadline expires | Timeout alert |
| Any HTTP error | A fast 500 response | Error alert |
| P95 above twice the limit | 61 ms, raw -0.40 | Severe slowdown |
| P95 above limit and raw below cutoff | 35 ms, raw -0.60 | Unusual slowdown |
| Otherwise | 35 ms, raw -0.50 or 25 ms, raw -0.60 | Clear |

Each comparison is strict. At exactly 60 ms the forest can still trigger an unusual slowdown. An error or timeout can trigger even if the score looks ordinary. A feature that is always zero in training gives a tree no useful split. That explains the need for explicit failure checks.

## From alert to investigation
For newly trained services the alert contributes 1 to A when active and 0 when clear. Express also measures self-time share and change from baseline. A clear service can have a high rank. Check the reason and trace before assigning blame. A missing model shows warming up. Bundles without latencyLimit retain the earlier forest-only decision and continuous strength until retraining.

## Two different settings
Window controls chart grouping. Live predictions use the latest observed second. The benchmark uses separate groups of checkouts. Settings controls the fixed comparison for the next run, which triggers when any service exceeds the configured P95 (default 250 ms) or 5% errors.

## Saved hybrid run on 18 December 2026
The benchmark sent 164 checkouts across 44 groups. Each service trained on 20 healthy groups and used 8 more for validation. The final 16 groups tested eight scenarios twice. Each group sent three concurrent checkouts, or five for high traffic. Slow calls used a 500 ms delay. The payment deadline was 300 ms in timeout tests.

| Detector | TP | FP | TN | FN | Accuracy | Mean delay on hits |
|---|---|---|---|---|---|---|
| Hybrid | 10 | 0 | 6 | 0 | 100% | 1052.8 ms |
| Fixed | 10 | 0 | 6 | 0 | 100% | 1007.5 ms |

Both methods identified all ten faults and cleared all six healthy windows. The first candidate matched the injected service in 10 of 10 faulty windows. Delay includes the one-second benchmark wait and, for hybrid, the prediction request. This small test cannot establish performance on new workloads.

In the first payment failure, P95 was only 15.24 ms, below the learned 45.43 ms limit. All three payments failed. The hybrid detector reported error. The fixed rule also triggered because the error rate exceeded 5%. The payment ranking score was 0.60, from A = 1, L = 0.336 and D = 0.

After the benchmark we sent 20 extra slow-db requests. Overview therefore shows 184 checkouts. The live Anomalies view shows three alerts because gateway and order also waited for the database. Evaluation still reports only the 16 held-out benchmark windows.

## Separate comparison across three earlier runs
Each run used 20 training, 8 validation and 16 held-out test windows. All three detectors saw the same measurements. A window counts once if any service alerts. Of 48 test windows, 30 had injected faults and 18 were healthy.

| Detector | TP | FP | TN | FN | Accuracy | F1 |
|---|---|---|---|---|---|---|
| Original forest | 27 | 10 | 8 | 3 | 72.92% | 80.60% |
| Hybrid | 30 | 1 | 17 | 0 | 97.92% | 98.36% |
| Fixed | 30 | 0 | 18 | 0 | 100% | 100% |

Hybrid precision was 30/31 (96.77%). Recall was 30/30 (100%). F1 was 60/61. Accuracy was 47/48. The false positive rate was 1/18 (5.56%). The fixed rule handled these obvious faults best. A single Evaluation screen reports one run. Only aggregate counts remain for this earlier replay.

This earlier replay measured detection only. Measure localization separately using the first ranked service on faulty windows. More diverse tests should include benign errors, moderate delays, changes in load and simultaneous faults.

## Inspect the evidence
[Raw predictions](evaluation.json) | [Evaluation screen](Evaluation.png) | [Live alert details](Anomalies.png)

The JSON retains the field name forest for compatibility. Check detector = hybrid on the ranked rows. Run Evaluation in another project for an independent result. The CLI benchmark replaces the saved JSON. See [testing](testing.md) for the capture procedure.
