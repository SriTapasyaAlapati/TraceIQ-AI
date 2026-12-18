import express from "express";
import mongoose from "mongoose";
import { setTimeout as wait } from "node:timers/promises";
import { tracing } from "./sdk/index.js";
const service = process.argv[2];
const {
  INTERNAL: internal,
  COLLECTOR,
  ORDER,
  PAYMENT,
  MONGO,
  BIND,
} = process.env;
if (!internal) throw Error("Missing internal secret");
const app = express();
if (service === "order")
  await mongoose.connect(MONGO, { serverSelectionTimeoutMS: 30000 });
const sdk = tracing({
  service,
  internal,
  url: COLLECTOR || "http://127.0.0.1:4000",
});
app.get("/health", (q, r) => r.send("ok"));
app.use(
  (q, r, next) =>
    q.get("x-internal") === internal ? next() : r.sendStatus(403),
  express.json({ limit: "4kb" }),
  sdk.middleware,
);
app.post("/checkout", async (q, r) => {
  const { scenario, latency, failure, index } = q.body;
  const jitter = () => wait(5 + Math.random() * 20);
  if (service === "payment") {
    await jitter();
    if (scenario === "slow-api" || (scenario === "spikes" && index % 3 === 0))
      await wait(latency);
    if (scenario === "timeout") {
      await wait(350);
      return r.sendStatus(504);
    }
    return r.sendStatus(
      scenario === "failure" && Math.random() * 100 < failure ? 502 : 200,
    );
  }
  if (service === "order")
    await sdk.nested("database", "catalog.findOne", async () => {
      await mongoose.connection.collection("catalog").findOne({ sku: "demo" });
      await jitter();
      if (scenario === "slow-db") await wait(latency);
    });
  const gateway = service === "gateway";
  const url = gateway
    ? ORDER || "http://127.0.0.1:4002"
    : PAYMENT || "http://127.0.0.1:4003";
  try {
    const response = await fetch(url + "/checkout", {
      method: "POST",
      headers: {
        ...sdk.headers(),
        "x-run": q.get("x-run"),
        "x-project": q.get("x-project"),
        "x-internal": internal,
        "content-type": "application/json",
      },
      body: JSON.stringify(q.body),
      signal: AbortSignal.timeout(
        gateway ? 5000 : scenario === "timeout" ? 300 : 3000,
      ),
    });
    await response.text();
    r.sendStatus(response.status);
  } catch (e) {
    r.sendStatus(e.name === "TimeoutError" ? 504 : 503);
  }
});
app.listen(
  { gateway: 4001, order: 4002, payment: 4003 }[service],
  BIND || "127.0.0.1",
);
