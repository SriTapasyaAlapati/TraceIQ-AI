import { it, expect, afterAll, beforeAll } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { app } from "../server/app";
import { connect, Span, Project, User } from "../server/db";
const api = request(app),
  id = randomBytes(10).toString("hex");
const credentials = { email: id + "@example.org", password: id };
const emails = [credentials.email, "b" + credentials.email];
let owner, other, base, key, project;
const auth = (token) => ({ authorization: "Bearer " + token });
beforeAll(async () => {
  await connect();
  await api.post("/api/auth/register").send(credentials).expect(200);
  owner = auth(
    (await api.post("/api/auth/login").send(credentials).expect(200)).body
      .token,
  );
  other = auth(
    (
      await api
        .post("/api/auth/register")
        .send({ ...credentials, email: emails[1] })
    ).body.token,
  );
  const p = (
    await api
      .post("/api/projects")
      .set(owner)
      .send({ name: "integration" })
      .expect(201)
  ).body;
  key = p.key;
  project = p._id;
  base = "/api/projects/" + project;
}, 30000);
afterAll(async () => {
  if (project) {
    await Span.deleteMany({ project });
    await Project.deleteOne({ _id: project });
  }
  await User.deleteMany({ email: { $in: emails } });
  await mongoose.disconnect();
});
it("rejects invalid credentials and anonymous requests", async () => {
  await api
    .post("/api/auth/login")
    .send({ ...credentials, password: "incorrect" })
    .expect(401);
  await api.get("/api/projects").expect(401);
});
it("denies other users", async () => {
  await api
    .get(base + "/overview")
    .set(other)
    .expect(404);
  await api.delete(base).set(other).expect(404);
});
it("rejects invalid simulator inputs", async () => {
  await api
    .post(base + "/simulations")
    .set(owner)
    .send({ scenario: "normal", rps: 1000 })
    .expect(400);
});
it("validates project keys, deduplicates and retrieves spans", async () => {
  const s = {
    service: "order",
    operation: "/checkout",
    start: Date.now(),
    duration: 10,
    spanId: "a".repeat(16),
    traceId: "b".repeat(32),
    code: 200,
    parentSpanId: null,
  };
  const post = (data, k = key) =>
    api.post("/api/ingest/spans").set("x-api-key", k).send(data);
  await post(s, "invalid").expect(401);
  await post({ ...s, project: "bad" }).expect(400);
  await post(s).expect(200, { inserted: 1 });
  await post(s).expect(200, { inserted: 0 });
  expect(
    (await api.get(base + "/traces/" + s.traceId).set(owner)).body.duration,
  ).toBe(10);
});
