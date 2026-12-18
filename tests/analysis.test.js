import { it, expect } from "vitest";
import { tree, graph, stats, exclusive, rank } from "../server/analysis";
const s = (spanId, parentSpanId, start = 0, duration = 10) => ({
  spanId,
  parentSpanId,
  start,
  duration,
  service: spanId,
  code: 200,
});
it("orders DFS and preserves root duration", () => {
  const t = tree([s("b", "a", 2, 3), s("a", null)]);
  expect(t.spans.map((x) => x.self)).toEqual([7, 3]);
  expect(t.duration).toBe(10);
});
it("keeps orphans", () => expect(tree([s("a", "z")]).incomplete).toBe(true));
it("terminates on cycles", () => {
  const t = tree([s("a", "b"), s("b", "a")]);
  expect(t.incomplete).toBe(true);
  expect(t.spans).toHaveLength(2);
});
it("clips and merges nested overlaps", () =>
  expect(
    exclusive(s("a"), [
      s("b", "a", -2, 6),
      s("c", "a", 2, 4),
      s("d", "a", 8, 8),
    ]),
  ).toBe(2));
it("groups edges and finds upstream callers", () => {
  const rows = tree([s("a"), s("b", "a"), s("c", "b")]).spans;
  const g = graph(rows.concat(rows));
  expect(g.edges).toHaveLength(2);
  expect(g.upstream("c")).toEqual(["b", "a"]);
});
it("nearest rank and empty", () => {
  expect(stats([])).toBeNull();
  expect(
    stats(Array.from({ length: 100 }, (_, i) => s("a", null, 0, i + 1))),
  ).toMatchObject({ p50: 50, p95: 95, p99: 99 });
});
it("prefers downstream self time", () =>
  expect(
    rank(
      [
        { service: "a", self: 1 },
        { service: "b", self: 9 },
      ],
      graph([]),
    )[0].service,
  ).toBe("b"));
