import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
let token = "";
async function call(
  path,
  body,
  method = body ? "POST" : "GET",
  expected = 200,
  headers = {},
) {
  const res = await fetch("http://127.0.0.1:5173/api/" + path, {
    method,
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, expected, path);
  return res.json();
}
token = (await call("auth/login", JSON.parse(readFileSync(process.env.TRACEIQ_LOGIN_FILE || "demo.local.json"))))
  .token;
const p = await call(
  "projects",
  { name: "Temporary integration check" },
  "POST",
  201,
);
const base = "projects/" + p._id;
const updated = await call(
  base,
  { name: "Check rotation", rotate: true },
  "PATCH",
);
assert.notEqual(updated.key, p.key);
await call("ingest/spans", {}, "POST", 401, { "x-api-key": p.key });
await call("ingest/spans", {}, "POST", 400, { "x-api-key": updated.key });
await call(
  base + "/simulations",
  { scenario: "slow-db", count: 100, rps: 4 },
  "POST",
  202,
);
await wait(1750);
await call(base + "/stop", {});
await wait(2200);
const x = await call(base + "/overview");
assert.equal(x.runs[0].state, "stopped");
assert.ok(x.runs[0].sent < 100);
assert.equal(x.edges.length, 3);
assert.equal(x.ranked[0].service, "database");
const t = await call(base + "/traces/" + x.traces[0].traceId);
assert.equal(t.spans.length, 4);
assert.ok(t.duration >= 500);
console.log(x.runs[0].state, x.runs[0].sent, x.ranked[0].service, t.duration);
await call(base, undefined, "DELETE");
await call(base + "/overview", undefined, "GET", 404);
console.log("rotation, workload, stop, graph, ranking, deletion passed");
