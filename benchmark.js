import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
let token = "";
async function call(path, body) {
  const r = await fetch("http://127.0.0.1:5173/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error(path + " " + r.status + " " + (await r.text()));
  return r.json();
}
const credentials = {
  email: randomBytes(8).toString("hex") + "@example.org",
  password: randomBytes(20).toString("hex"),
};
await call("auth/register", credentials);
token = (await call("auth/login", credentials)).token;
const p = await call("projects", { name: "Checkout lab", window: 1 });
const base = "projects/" + p._id + "/";
fs.writeFileSync(process.env.TRACEIQ_LOGIN_FILE || "demo.local.json", JSON.stringify(credentials));
await call(base + "simulations", { scenario: "benchmark" });
for (let i = 0; i < 150; i++) {
  await wait(2000);
  const { runs, evaluation } = await call(base + "overview");
  console.log(runs[0].state, runs[0].progress);
  if (runs[0].state === "complete") {
    fs.mkdirSync("docs", { recursive: true });
    fs.writeFileSync(
      "docs/evaluation.json",
      JSON.stringify(evaluation, null, 2),
    );
    console.log(evaluation.forest, evaluation.fixed, evaluation.top1);
    process.exit(0);
  }
  if (runs[0].state !== "running") break;
}
throw Error("Benchmark incomplete");
