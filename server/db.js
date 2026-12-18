import mongoose from "mongoose";
import { z } from "zod";
const hex = (n) =>
  z
    .string()
    .regex(new RegExp("^[a-f0-9]{" + n + "}$"))
    .refine((x) => !/^0+$/.test(x));
export const name = z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/);
export const span = z
  .object({
    traceId: hex(32),
    spanId: hex(16),
    parentSpanId: hex(16).nullable(),
    service: name,
    operation: z.string().regex(/^[\w/:. -]{1,100}$/),
    method: name.optional(),
    start: z.number().int().positive().max(8640000000000000),
    duration: z.number().finite().min(0).max(3600000),
    code: z.number().int().min(100).max(599),
    timeout: z.boolean().default(false),
    error: name.optional(),
    run: hex(24).optional(),
  })
  .strict();
const model = (n, fields, indexes = []) => {
  const s = new mongoose.Schema(fields, { timestamps: true });
  for (const i of indexes) s.index(...i);
  return mongoose.model(n, s);
};
export const User = model("User", {
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true, select: false },
});
export const Project = model("Project", {
  owner: { type: String, index: true },
  name: String,
  key: { type: String, unique: true, select: false },
  window: { type: Number, default: 30 },
  threshold: { type: Number, default: 250 },
  evaluation: Object,
});
export const Span = model(
  "Span",
  {
    project: String,
    traceId: String,
    spanId: String,
    parentSpanId: String,
    service: String,
    operation: String,
    method: String,
    start: Number,
    duration: Number,
    code: Number,
    timeout: Boolean,
    error: String,
    run: String,
  },
  [
    [{ project: 1, traceId: 1, spanId: 1 }, { unique: true }],
    [{ project: 1, start: -1 }],
    [{ project: 1, service: 1, start: -1 }],
    [{ project: 1, run: 1 }],
  ],
);
export const Run = model(
  "Run",
  {
    project: String,
    config: Object,
    state: String,
    sent: Number,
    failed: Number,
    elapsed: Number,
    progress: String,
  },
  [[{ project: 1, createdAt: -1 }]],
);
export async function connect() {
  await mongoose.connect(process.env.MONGO, {
    serverSelectionTimeoutMS: 30000,
  });
  await Promise.all([User, Project, Span, Run].map((m) => m.init()));
}
