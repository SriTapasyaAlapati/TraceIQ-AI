import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
const id = (n) => randomBytes(n).toString("hex");
const ctx = new AsyncLocalStorage();
export function tracing({ service, url, key, internal }) {
  let pending = 0;
  async function send(s, k) {
    if (pending >= 128) return;
    pending++;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(url + "/api/ingest/spans", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-api-key": k,
              ...(internal ? { "x-internal": internal } : {}),
            },
            body: JSON.stringify(s),
            signal: AbortSignal.timeout(2000),
          });
          await res.text();
          if (res.status < 500 && res.status !== 429) return;
        } catch {}
        await new Promise((done) => setTimeout(done, 100 * (attempt + 1)));
      }
    } finally {
      pending--;
    }
  }
  function begin(parent, fields) {
    const s = {
      ...fields,
      traceId: parent.traceId || id(16),
      spanId: id(8),
      parentSpanId: parent.spanId || null,
      run: parent.run,
      start: Date.now(),
    };
    const t = performance.now();
    return {
      s,
      finish(code, error) {
        send(
          {
            ...s,
            duration: performance.now() - t,
            code,
            error: error || (code >= 400 ? "HTTPError" : undefined),
            timeout: code === 504,
          },
          parent.key,
        );
      },
    };
  }
  function middleware(req, res, next) {
    const m = /^00-([a-f0-9]{32})-([a-f0-9]{16})-[a-f0-9]{2}$/.exec(
      req.get("traceparent"),
    );
    const valid = m && !/^0+$/.test(m[1]) && !/^0+$/.test(m[2]);
    const k = internal ? req.get("x-project") : key;
    const { s, finish } = begin(
      {
        traceId: valid && m[1],
        spanId: valid && m[2],
        key: k,
        run: internal ? req.get("x-run") : undefined,
      },
      { service, method: req.method },
    );
    res.set("x-trace-id", s.traceId);
    res.once("close", () => {
      s.operation =
        typeof req.route?.path === "string" ? req.route.path : "unmatched";
      finish(res.writableFinished ? res.statusCode : 499);
    });
    ctx.run({ ...s, key: k }, next);
  }
  async function nested(service, operation, fn) {
    const parent = ctx.getStore();
    const { s, finish } = begin(parent, { service, operation });
    try {
      const value = await ctx.run({ ...s, key: parent.key }, fn);
      finish(200);
      return value;
    } catch (e) {
      finish(500, "OperationError");
      throw e;
    }
  }
  function headers() {
    const { traceId, spanId } = ctx.getStore();
    return { traceparent: "00-" + traceId + "-" + spanId + "-01" };
  }
  return { middleware, nested, headers };
}
