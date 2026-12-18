import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { randomBytes, createHash } from "node:crypto";
import { User, Project, Span, Run, span } from "./db.js";
import { monitor, active, ml } from "./monitor.js";
const { JWT_SECRET, INTERNAL } = process.env;
if (!(
  JWT_SECRET?.length >= 32 &&
  INTERNAL?.length >= 32 &&
  INTERNAL !== JWT_SECRET
))
  throw Error("Set distinct secrets");
const digest = (k) => createHash("sha256").update(k).digest("hex");
const generate = () => randomBytes(32).toString("hex");
const limit = (max) =>
  rateLimit({ windowMs: 60000, max, message: { error: "Try again later" } });
export const app = express();
app.use(helmet(), express.json({ limit: "128kb" }));
app.get("/health", (q, r) => r.json({ ok: true }));
app.use("/api/auth", limit(40));
const credentials = z.object({
  email: z.string().trim().email().max(200).toLowerCase(),
  password: z
    .string()
    .min(8)
    .refine((x) => Buffer.byteLength(x) <= 72),
});
for (const action of ["register", "login"])
  app.post("/api/auth/" + action, async (q, r) => {
    const { email, password } = credentials.parse(q.body);
    const u =
      action === "register"
        ? await User.create({
            email,
            password: await bcrypt.hash(password, 12),
          })
        : await User.findOne({ email }).select("+password");
    if (
      !u ||
      (action === "login" && !(await bcrypt.compare(password, u.password)))
    )
      return r.status(401).json({ error: "Invalid credentials" });
    r.json({
      email,
      token: jwt.sign({ sub: u.id }, JWT_SECRET, { expiresIn: "8h" }),
    });
  });
app.post(
  ["/api/ingest/spans", "/api/ingest/spans/batch"],
  limit(3000),
  async (q, r) => {
    const k = q.get("x-api-key") || "";
    const p = await Project.findOne(
      q.get("x-internal") === INTERNAL
        ? {
            _id: z
              .string()
              .regex(/^[a-f0-9]{24}$/)
              .parse(k),
          }
        : { key: digest(k) },
    );
    if (!p) return r.status(401).json({ error: "Invalid key" });
    const data = z
      .array(span)
      .min(1)
      .max(100)
      .parse(q.path.endsWith("/batch") ? q.body : [q.body]);
    const result = await Span.bulkWrite(
      data.map((s) => ({
        updateOne: {
          filter: { project: p.id, traceId: s.traceId, spanId: s.spanId },
          update: { $setOnInsert: { ...s, project: p.id } },
          upsert: true,
          timestamps: false,
        },
      })),
    );
    r.json({ inserted: result.upsertedCount });
  },
);
const api = express.Router();
app.use("/api", limit(600), api);
api.use((q, r, next) => {
  try {
    q.owner = jwt.verify(
      q.get("authorization")?.replace(/^Bearer /, ""),
      JWT_SECRET,
    ).sub;
  } catch {
    return r.status(401).json({ error: "Sign in again" });
  }
  next();
});
api.get("/projects", async (q, r) =>
  r.json(
    await Project.find({ owner: q.owner }).select("name window threshold"),
  ),
);
const settings = z.object({
  name: z.string().trim().min(1).max(60),
  window: z.number().int().min(1).max(300).optional(),
  threshold: z.number().min(1).max(60000).optional(),
});
api.post("/projects", async (q, r) => {
  const key = generate();
  const p = await Project.create({
    ...settings.parse(q.body),
    owner: q.owner,
    key: digest(key),
  });
  r.status(201).json({ _id: p.id, key });
});
const scoped = express.Router();
api.use(
  "/projects/:id",
  async (q, r, next) => {
    if (/^[a-f0-9]{24}$/.test(q.params.id))
      q.p = await Project.findOne({ _id: q.params.id, owner: q.owner });
    if (!q.p) return r.status(404).json({ error: "Unknown project" });
    next();
  },
  scoped,
);
scoped.patch("/", async (q, r) => {
  if (active.has(q.p.id))
    return r.status(409).json({ error: "Stop workload first" });
  const data = settings.partial().parse(q.body);
  const key = q.body.rotate === true ? generate() : undefined;
  if (key) data.key = digest(key);
  await q.p.updateOne({ $set: data });
  r.json({ key });
});
scoped.delete("/", async (q, r) => {
  const project = q.p.id;
  if (active.has(project))
    return r.status(409).json({ error: "Stop workload first" });
  await Promise.all([
    Run.deleteMany({ project }),
    Span.deleteMany({ project }),
    ml("/models/" + project, null, "DELETE"),
  ]);
  await q.p.deleteOne();
  r.json({ ok: true });
});
scoped.use(monitor);
app.use((q, r) => r.status(404).json({ error: "Unknown endpoint" }));
app.use((e, q, r, next) => {
  const code =
    e instanceof z.ZodError ? 400 : e.code === 11000 ? 409 : e.status || 500;
  console.warn(JSON.stringify({ code, type: e.name }));
  r.status(code).json({
    error:
      code === 409
        ? "Already exists"
        : code === 400
          ? "Invalid input. Check field formats and limits."
          : code === 413
            ? "Payload too large"
            : "Service unavailable",
  });
});
