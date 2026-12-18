export function groups(rows, key) {
  const map = new Map();
  for (const r of rows) {
    const k = key(r);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return map;
}
const end = (s) => s.start + s.duration;
export function exclusive(parent, children) {
  let cursor = parent.start,
    covered = 0;
  for (const c of [...children].sort((a, b) => a.start - b.start)) {
    const right = Math.min(end(parent), end(c));
    if (!Number.isFinite(right)) continue;
    covered += Math.max(0, right - Math.max(cursor, c.start));
    cursor = Math.max(cursor, right);
  }
  return Math.max(0, parent.duration - covered);
}
export function tree(rows) {
  const spans = [...rows].sort((a, b) => a.start - b.start);
  const byId = new Map(spans.map((s) => [s.spanId, s]));
  const children = groups(spans, (s) => s.parentSpanId);
  const roots = spans.filter((s) => !byId.has(s.parentSpanId));
  const seen = new Set(),
    ordered = [];
  let incomplete = roots.length !== 1 || !!roots[0]?.parentSpanId;
  for (const root of [...roots, ...spans]) {
    if (seen.has(root)) continue;
    const stack = [[root, 0]];
    while (stack.length) {
      const [s, depth] = stack.pop();
      if (seen.has(s)) {
        incomplete = true;
        continue;
      }
      seen.add(s);
      const kids = children.get(s.spanId) || [];
      ordered.push({
        ...s,
        depth,
        self: exclusive(s, kids),
        caller: byId.get(s.parentSpanId)?.service,
        end: end(s),
      });
      for (let i = kids.length - 1; i >= 0; i--)
        stack.push([kids[i], depth + 1]);
    }
  }
  if (!spans.length) return null;
  const start = spans[0].start,
    range = Math.max(...spans.map(end)) - start;
  return {
    traceId: spans[0].traceId,
    start,
    range,
    duration: incomplete ? range : roots[0].duration,
    incomplete,
    failed: spans.some((s) => s.code >= 400),
    spans: ordered,
  };
}
export function stats(rows, seconds = 30) {
  if (!rows.length) return null;
  const d = rows.map((s) => s.duration).sort((a, b) => a - b),
    count = d.length;
  const avg = (f) => rows.reduce((v, s) => v + f(s), 0) / count;
  const pct = (p) => d[Math.ceil(count * p) - 1];
  const mean = avg((s) => s.duration);
  return {
    count,
    rate: count / seconds,
    mean,
    p50: pct(0.5),
    p95: pct(0.95),
    p99: pct(0.99),
    max: d.at(-1),
    errors: avg((s) => Number(s.code >= 400)),
    timeouts: avg((s) => Number(!!s.timeout)),
    std: Math.sqrt(avg((s) => (s.duration - mean) ** 2)),
    self: avg((s) => s.self ?? s.duration),
    last: Math.max(...rows.map((s) => s.start)),
  };
}
export function graph(rows) {
  const edges = [],
    reverse = new Map();
  for (const list of groups(
    rows.filter((s) => s.caller && s.caller !== s.service),
    (s) => s.caller + ">" + s.service,
  ).values()) {
    const { caller: source, service: target } = list[0];
    if (!reverse.has(target)) reverse.set(target, []);
    reverse.get(target).push(source);
    edges.push({ source, target, ...stats(list) });
  }
  return {
    edges,
    upstream(service) {
      const queue = [service],
        seen = new Set(queue);
      for (const v of queue)
        for (const p of reverse.get(v) || [])
          if (!seen.has(p)) {
            queue.push(p);
            seen.add(p);
          }
      return queue.slice(1);
    },
  };
}
export function features(rows, seconds) {
  return Array.from(
    groups(rows, (s) => s.service),
    ([service, g]) => ({ service, ...stats(g, seconds) }),
  );
}
export function rank(
  rows,
  links,
  weights = (process.env.WEIGHTS || "0.5,0.3,0.2").split(",").map(Number),
) {
  const total = rows.reduce((a, x) => a + x.self, 0) || 1;
  return rows
    .map((x) => {
      const L = x.self / total,
        base = x.baseline;
      const D =
        base == null
          ? 0
          : Math.max(0, Math.min(1, (x.self - base) / Math.max(1, base)));
      const A = x.strength ?? 0;
      const [a, l, d] = weights;
      const score =
        (a * A + l * L + d * D) /
        ((x.raw == null ? 0 : a) + l + (base == null ? 0 : d) || 1);
      const advice = x.timeouts
        ? "Check downstream deadlines and retries."
        : x.errors
          ? "Inspect failed responses and dependency availability."
          : x.service === "database"
            ? "Check query plans and connection pool wait."
            : x.anomaly && D < 0.2
              ? "Check traffic mix and downstream waits before escalating."
              : "Inspect local work and compare with upstream timings.";
      return {
        ...x,
        A,
        L,
        D,
        score,
        advice,
        upstream: links.upstream(x.service),
      };
    })
    .sort((a, b) => b.score - a.score);
}
