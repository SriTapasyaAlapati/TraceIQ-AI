import { Router } from "express";
import { z } from "zod";
import { Span, Run } from "./db.js";
import { groups, features, tree, graph, stats, rank } from "./analysis.js";
import { config, execute, active, ml } from "./workload.js";
export { active, ml };
export const monitor = Router();
monitor.post("/simulations", async (q, r) => {
  const project = q.p.id;
  const params = config.parse(q.body);
  if (active.has(project) || active.size >= 3)
    return r.status(409).json({ error: "Workload already active" });
  const control = new AbortController();
  active.set(project, control);
  try {
    const run = await Run.create({
      project,
      config: params,
      state: "running",
      sent: 0,
      failed: 0,
    });
    execute(q.p, run, control.signal).catch(() =>
      console.warn('{"event":"run save failure"}'),
    );
    r.status(202).json(run);
  } catch (e) {
    active.delete(project);
    throw e;
  }
});
monitor.post("/stop", (q, r) => {
  active.get(q.p.id)?.abort();
  r.json({ ok: true });
});
async function analyze(p, spans, seconds) {
  const links = graph(spans);
  const rows = features(spans, seconds);
  let scored = rows.map((x) => ({ ...x, status: "ML offline" }));
  try {
    scored = await ml("/predict", { project: p.id, rows });
  } catch {}
  return { ranked: rank(scored, links), edges: links.edges };
}
monitor.get("/traces/:id", async (q, r) => {
  const traceId = z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .parse(q.params.id);
  const rows = await Span.find({ project: q.p.id, traceId })
    .limit(10000)
    .lean();
  const trace = tree(rows);
  if (!trace) return r.status(404).json({ error: "Trace unavailable" });
  r.json({
    ...trace,
    ranked: rank(features(trace.spans, 1), graph(trace.spans)),
  });
});
monitor.get("/overview", async (q, r) => {
  const project = q.p.id;
  const minutes = z.coerce
    .number()
    .int()
    .min(1)
    .max(1440)
    .default(15)
    .parse(q.query.minutes);
  const rows = await Span.find({
    project,
    start: { $gte: Date.now() - minutes * 60000, $lte: Date.now() },
  })
    .sort({ start: -1 })
    .limit(6000)
    .lean();
  const traces = Array.from(groups(rows, (s) => s.traceId).values(), tree).sort(
    (a, b) => b.start - a.start,
  );
  const spans = traces.flatMap((t) => t.spans);
  const roots = traces.map((t) => ({
    start: t.start,
    duration: t.duration,
    code: t.failed ? 500 : 200,
  }));
  const window = q.p.window;
  const series = Array.from(
    groups(roots, (x) => Math.floor(x.start / (window * 1000)) * window * 1000),
    ([time, g]) => ({ time, ...stats(g, window) }),
  ).reverse();
  const latest = traces
    .filter((t) => t.start > traces[0].start - 1000)
    .flatMap((t) => t.spans);
  const current = await analyze(q.p, latest, 1);
  const links = graph(spans);
  const services = features(spans, minutes * 60).map((x) => ({
    ...x,
    upstream: links.upstream(x.service),
  }));
  const runs = await Run.find({ project }).sort({ createdAt: -1 }).limit(10);
  r.json({
    summary: stats(roots, minutes * 60),
    series,
    services,
    edges: links.edges,
    ranked: current.ranked,
    runs,
    evaluation: q.p.evaluation,
    limited: rows.length === 6000,
    traces: traces.map(({ spans, ...t }) => ({
      ...t,
      services: [...new Set(spans.map((s) => s.service))],
      run: spans[0].run,
    })),
  });
});
