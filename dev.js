import { spawn } from "node:child_process";
const python =
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python";
const jobs = [
  [python, "-m", "uvicorn", "ml.main:app"],
  ...["gateway", "order", "payment"].map((s) => [
    process.execPath,
    "demo.js",
    s,
  ]),
  [process.execPath, "server/index.js"],
  [process.execPath, "node_modules/vite/bin/vite.js"],
];
const children = jobs.map(([cmd, ...args]) =>
  spawn(cmd, args, { stdio: "inherit" }),
);
function stop() {
  children.forEach((c) => c.kill());
}
children.forEach((c) => c.once("exit", stop));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
