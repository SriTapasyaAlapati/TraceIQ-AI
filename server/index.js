import { connect, Run } from "./db.js";
import { app } from "./app.js";
await connect();
await Run.updateMany({ state: "running" }, { state: "interrupted" });
app.listen(4000, process.env.BIND || "127.0.0.1", () =>
  console.log('{"event":"collector ready"}'),
);
