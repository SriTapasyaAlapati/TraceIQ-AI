import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { Span } from "./db.js";
import { features, graph, groups, tree, rank } from "./analysis.js";
export const config = z
  .object({
    scenario: z.enum([
      "normal",
      "slow-db",
      "failure",
      "high",
      "slow-api",
      "timeout",
      "spikes",
      "recovery",
      "benchmark",
    ]),
    count: z.number().int().min(1).max(200).default(20),
    rps: z.number().int().min(1).max(10).default(4),
    seconds: z.number().int().min(1).max(120).default(30),
    latency: z.number().int().min(10).max(1500).default(500),
    failure: z.number().min(0).max(100).default(100),
  })
  .strict();
export const active = new Map();
export async function ml(path, data, method = "POST") {
  const res = await fetch((process.env.ML || "http://127.0.0.1:8000") + path, {
    method,
    body: data ? JSON.stringify(data) : undefined,
    headers: {
      "content-type": "application/json",
      "x-internal": process.env.INTERNAL,
    },
    signal: AbortSignal.timeout(path === "/train" ? 60000 : 8000),
  });
  if (!res.ok) throw Error("ML " + res.status);
  return res.json();
}
async function checkout(run, scenario, index) {
  try {
    const res = await fetch(
      (process.env.GATEWAY || "http://127.0.0.1:4001") + "/checkout",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal": process.env.INTERNAL,
          "x-project": run.project,
          "x-run": run.id,
        },
        body: JSON.stringify({ ...run.config, scenario, index }),
        signal: AbortSignal.timeout(6000),
      },
    );
    await res.text();
    if (!res.ok) run.failed++;
    return res.headers.get("x-trace-id");
  } catch {
    run.failed++;
    return null;
  } finally {
    run.sent++;
  }
}
function measure(samples, flag) {
  let tp = 0,
    tn = 0,
    fp = 0,
    fn = 0;
  for (const x of samples) {
    if (x.target) x[flag] ? tp++ : fn++;
    else x[flag] ? fp++ : tn++;
  }
  const ratio = (a, b) => (b ? a / b : 0);
  return {
    tp,
    tn,
    fp,
    fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
    accuracy: (tp + tn) / samples.length,
    fpr: ratio(fp, fp + tn),
    meanDelayMs:
      samples
        .filter((x) => x.target && x[flag])
        .reduce((s, x) => s + x[flag + "Delay"], 0) / tp || null,
  };
}
async function benchmark(p, run, signal) {
  const train = Number(process.env.MIN_WINDOWS || 20),
    validation = 8;
  const tests = [
    "normal",
    "high",
    "slow-db",
    "failure",
    "slow-api",
    "timeout",
    "spikes",
    "recovery",
  ];
  const samples = [],
    results = [];
  for (let i = 0; i < train + validation + tests.length * 2; i++) {
    signal.throwIfAborted();
    if (i === train + validation)
      await ml("/train", {
        project: p.id,
        train: samples.slice(0, train).flat(),
        validation: samples.slice(train).flat(),
      });
    const test = i >= train + validation;
    const scenario = test
      ? tests[(i - train - validation) % tests.length]
      : i % 2
        ? "high"
        : "normal";
    run.progress =
      (test ? "Test " : i < train ? "Fit " : "Validate ") +
      scenario +
      " · " +
      (i + 1) +
      "/" +
      (train + validation + 16);
    await run.save();
    const start = Date.now();
    const ids = await Promise.all(
      Array.from({ length: scenario === "high" ? 5 : 3 }, (_, j) =>
        checkout(run, scenario, j),
      ),
    );
    let rows = [];
    for (let retry = 0; retry < 35; retry++) {
      await wait(60);
      rows = await Span.find({
        project: p.id,
        run: run.id,
        traceId: { $in: ids },
      }).lean();
      if (rows.length === ids.length * 4) break;
    }
    if (
      rows.length !== ids.length * 4 ||
      (!test && rows.some((s) => s.code >= 400))
    )
      throw Error("Incomplete benchmark");
    const spans = Array.from(groups(rows, (s) => s.traceId).values()).flatMap(
      (g) => tree(g).spans,
    );
    const batch = features(spans, 1);
    await wait(Math.max(0, 1000 - (Date.now() - start)));
    if (!test) {
      samples.push(batch);
      continue;
    }
    const fixed = batch.some((x) => x.p95 > p.threshold || x.errors > 0.05);
    const fixedDelay = Date.now() - start;
    const ranked = rank(
      await ml("/predict", { project: p.id, rows: batch }),
      graph(spans),
    );
    const target =
      scenario === "slow-db"
        ? "database"
        : ["normal", "high", "recovery"].includes(scenario)
          ? null
          : "payment";
    results.push({
      scenario,
      target,
      top: ranked[0].service,
      forest: ranked.some((x) => x.anomaly),
      forestDelay: Date.now() - start,
      fixed,
      fixedDelay,
      ranked,
    });
  }
  const faults = results.filter((x) => x.target);
  p.evaluation = {
    train,
    validation,
    test: results.length,
    at: Date.now(),
    threshold: p.threshold,
    forest: measure(results, "forest"),
    fixed: measure(results, "fixed"),
    top1: faults.filter((x) => x.top === x.target).length / faults.length,
    results,
  };
  await p.save();
}
export async function execute(p, run, signal) {
  const start = Date.now();
  try {
    const { scenario, count, rps, seconds } = run.config;
    if (scenario === "benchmark") await benchmark(p, run, signal);
    else {
      const pending = [];
      for (
        let i = 0;
        i < count && !signal.aborted && Date.now() - start < seconds * 1000;
        i++
      ) {
        pending.push(checkout(run, scenario, i));
        await wait(1000 / (scenario === "high" ? 10 : rps));
        if (i % 4 === 0) await run.save();
      }
      await Promise.all(pending);
    }
    run.state = signal.aborted ? "stopped" : "complete";
  } catch (e) {
    run.state = signal.aborted ? "stopped" : "failed";
    console.warn(
      JSON.stringify({ event: "workload", reason: e.message.slice(0, 90) }),
    );
  } finally {
    active.delete(p.id);
    run.elapsed = Date.now() - start;
    await run.save();
  }
}
