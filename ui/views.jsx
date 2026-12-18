import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { ReactFlow, Background, Controls, MarkerType } from "@xyflow/react";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
export const fields = (e) => Object.fromEntries(new FormData(e.currentTarget));
const num = (x) => (x == null ? "—" : Number(x.toFixed(2)).toLocaleString());
const ms = (x) => (x == null ? "—" : num(x) + " ms");
const pct = (x) => (x == null ? "—" : num(100 * x) + "%");
const time = (x) => new Date(x).toLocaleTimeString();
function Table({ heads, rows }) {
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {heads.split("|").map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No matching observations.</p>}
    </div>
  );
}
function Chart({ series, k, title, color }) {
  return (
    <article>
      <h2>{title}</h2>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={series} margin={{ right: 18 }}>
          <CartesianGrid vertical={false} stroke="#eaedf4" />
          <XAxis dataKey="time" tickFormatter={time} minTickGap={40} />
          <YAxis width={42} />
          <Tooltip labelFormatter={time} formatter={num} />
          <Area
            dataKey={k}
            stroke={color}
            fill={color}
            fillOpacity={0.09}
            strokeWidth={2}
            isAnimationActive={false}
            dot={series.length < 3}
          />
        </AreaChart>
      </ResponsiveContainer>
    </article>
  );
}
function status(x) {
  return (
    <small className={x?.anomaly ? "bad" : ""}>
      {!x
        ? "Idle"
        : x.anomaly
          ? "Anomaly"
          : x.status === "ready"
            ? "In range"
            : x.status}
    </small>
  );
}
function Services({ data, detail }) {
  const x = data.services.find((s) => s.service === detail);
  return (
    <article>
      <h2>Service health</h2>
      <Table
        heads="Service|Requests|Mean|P95|Errors|Latest window|Last seen"
        rows={data.services.map((s) => [
          <Link to={"/Services/" + s.service}>{s.service}</Link>,
          s.count,
          ms(s.mean),
          ms(s.p95),
          pct(s.errors),
          status(data.ranked.find((a) => a.service === s.service)),
          time(s.last),
        ])}
      />
      {x && (
        <>
          <h2>{x.service}</h2>
          <p>
            P50 {ms(x.p50)} · P99 {ms(x.p99)} · Max {ms(x.max)} · Self{" "}
            {ms(x.self)} · σ {ms(x.std)} · Timeouts {pct(x.timeouts)} ·{" "}
            {num(x.rate)} req/s
          </p>
          Potential upstream impact · {x.upstream.join(", ") || "None observed"}{" "}
          <Link to={"/Traces?service=" + x.service}>Browse traces</Link>
        </>
      )}
    </article>
  );
}
function Ranking({ rows }) {
  return (
    <article>
      <h2>Investigation order</h2>
      <p>
        Ranked by anomaly strength, exclusive time share and deviation. Expand
        for evidence.
      </p>
      {rows.map((x, i) => (
        <details key={x.service}>
          <summary>
            {i + 1}　{x.service}　{ms(x.self)} self　{status(x)}　Score{" "}
            {num(x.score)}
          </summary>
          <p>
            Current mean {ms(x.mean)} · Historical self {ms(x.baseline)} ·
            Errors {pct(x.errors)} · P95 {ms(x.p95)} · Last seen {time(x.last)}
          </p>
          <p>
            {x.raw == null
              ? "Heuristic only"
              : "Raw " +
                x.raw.toFixed(4) +
                " · cutoff " +
                x.cutoff.toFixed(4) +
                " · analyzed " +
                time(x.analyzed)}{" "}
            · A {num(x.A)} / L {num(x.L)} / D {num(x.D)}
          </p>
          {x.detector === "hybrid" && (
            <p>Hybrid detector | {x.reason || "Clear"} | P95 limit {ms(x.latencyLimit)}</p>
          )}
          <p>Upstream · {x.upstream.join(", ") || "None observed"}</p>
          {x.advice}
          {x.errors > 0 && (
            <p className="bad">
              Observed HTTP errors. Investigate even if the model is in range.
            </p>
          )}
        </details>
      ))}
    </article>
  );
}
export function Trace({ trace: t }) {
  const [selected, set] = useState();
  return (
    <>
      <article>
        <h2>{t.traceId}</h2>
        <p>
          {ms(t.duration)} · {t.failed ? "Failed" : "Success"}{" "}
          {t.incomplete ? "· Incomplete" : ""} · Select a span for details
        </p>
        {t.spans.map((s) => (
          <button key={s.spanId} className="water" onClick={() => set(s)}>
            <span style={{ paddingLeft: s.depth * 12 }}>{s.service}</span>
            <span className="track">
              <i
                style={{
                  left: (100 * (s.start - t.start)) / (t.range || 1) + "%",
                  width: (100 * s.duration) / (t.range || 1) + "%",
                  background: s.code >= 400 ? "#de516e" : "#6454ed",
                }}
              />
            </span>
            {ms(s.duration)}
          </button>
        ))}
        {selected && <pre>{JSON.stringify(selected, null, 2)}</pre>}
      </article>
      <Ranking rows={t.ranked} />
    </>
  );
}
function Traces({ data, detail, read }) {
  const params = new URLSearchParams(location.search);
  const [filter, set] = useState({
      service: params.get("service"),
      run: params.get("run"),
    }),
    [page, go] = useState(0),
    [trace, show] = useState(),
    [error, fail] = useState("");
  useEffect(() => {
    if (detail)
      read("/traces/" + detail)
        .then(show)
        .catch((e) => fail(e.message));
  }, [detail]);
  if (detail)
    return trace ? (
      <Trace trace={trace} />
    ) : (
      <article>{error || "Loading spans…"}</article>
    );
  const xs = data.traces.filter(
    (t) =>
      (!filter.run || filter.run === t.run) &&
      (!filter.service || t.services.includes(filter.service)) &&
      (!filter.id || t.traceId.includes(filter.id)) &&
      (!filter.min || t.duration >= +filter.min) &&
      (!filter.after || t.start >= Date.parse(filter.after)) &&
      (!filter.status || t.failed === (filter.status === "Failed")),
  );
  return (
    <article>
      <form
        className="flex flex-wrap gap-3"
        onChange={(e) => {
          set({ ...filter, [e.target.name]: e.target.value });
          go(0);
        }}
      >
        <label>
          Trace ID
          <input name="id" />
        </label>
        <label>
          Service
          <select name="service" defaultValue={filter.service || ""}>
            <option value="">Any</option>
            {data.services.map((s) => (
              <option key={s.service}>{s.service}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select name="status">
            <option value="">Any</option>
            <option>Failed</option>
            <option>Success</option>
          </select>
        </label>
        <label>
          Min ms
          <input type="number" name="min" />
        </label>
        <label>
          After
          <input type="datetime-local" name="after" />
        </label>
      </form>
      <Table
        heads="Trace ID|Start|Duration|Status|Services"
        rows={xs
          .slice(page * 15, page * 15 + 15)
          .map((t) => [
            <Link to={"/Traces/" + t.traceId}>{t.traceId}</Link>,
            time(t.start),
            ms(t.duration),
            t.failed ? "Failed" : "Success",
            t.services.length,
          ])}
      />
      <button disabled={!page} onClick={() => go(page - 1)}>
        Previous
      </button>{" "}
      {page + 1} / {Math.ceil(xs.length / 15) || 1}{" "}
      <button
        disabled={(page + 1) * 15 >= xs.length}
        onClick={() => go(page + 1)}
      >
        Next
      </button>
    </article>
  );
}
function MapView({ data }) {
  const [detail, set] = useState();
  const nodes = data.services.map((s, i) => ({
    id: s.service,
    position: { x: (i % 2) * 420, y: Math.floor(i / 2) * 200 },
    data: {
      label: (
        <>
          {s.service} {status(data.ranked.find((x) => x.service === s.service))}
        </>
      ),
    },
  }));
  const edges = data.edges.map((e) => ({
    ...e,
    id: e.source + ">" + e.target,
    label: e.count + " · " + ms(e.mean) + " · " + pct(e.errors),
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: e.errors ? "#de516e" : "#6655ed", strokeWidth: 2 },
  }));
  return (
    <>
      <article>
        <h2>Observed calls</h2>
        <p>
          Requests · Mean latency · Errors. Select a node to see upstream
          impact.
        </p>
        <div style={{ height: 380 }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            fitView
            onNodeClick={(_, n) => set(n.id)}
          >
            <Background />
            <Controls />
          </ReactFlow>
        </div>
      </article>
      <Services data={data} detail={detail} />
    </>
  );
}
function Simulator({ data, act }) {
  const busy = data.runs[0]?.state === "running";
  return (
    <>
      <article>
        <h2>Checkout workload</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = fields(e);
            for (const k in f) if (k !== "scenario") f[k] = +f[k];
            act("/simulations", f);
          }}
        >
          <div className="flex flex-wrap gap-4">
            <label>
              Scenario
              <select name="scenario">
                {[
                  "normal",
                  "slow-db",
                  "failure",
                  "high",
                  "slow-api",
                  "timeout",
                  "spikes",
                  "recovery",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {Object.entries({
              count: ["Requests", 20, 200],
              rps: ["Requests / s", 4, 10],
              seconds: ["Time limit (s)", 30, 120],
              latency: ["Delay (ms)", 500, 1500],
              failure: ["Failure %", 100, 100],
            }).map(([k, [label, v, max]]) => (
              <label key={k}>
                {label}
                <input
                  required
                  name={k}
                  type="number"
                  min={k === "failure" ? 0 : k === "latency" ? 10 : 1}
                  max={max}
                  defaultValue={v}
                />
              </label>
            ))}
          </div>
          <p>
            High traffic uses 10 requests/s. Timeout uses a 300 ms payment
            deadline. Delay applies to slow calls and spikes.
          </p>
          <button disabled={busy}>Start simulation</button>{" "}
          <button
            type="button"
            className="quiet"
            disabled={!busy}
            onClick={() => act("/stop", {})}
          >
            Stop
          </button>
        </form>
      </article>
      <article>
        <h2>Recent runs</h2>
        <Table
          heads="Scenario|State|Progress|Completed|Failed|Elapsed|Journey"
          rows={data.runs.map((x) => [
            x.config.scenario,
            x.state,
            x.progress || "—",
            x.sent,
            x.failed,
            ms(x.elapsed),
            <Link to={"/Traces?run=" + x._id}>View traces</Link>,
          ])}
        />
      </article>
    </>
  );
}
function Evaluation({ data, act }) {
  const x = data.evaluation;
  const hybrid = x?.results?.[0]?.ranked?.some((r) => r.detector === "hybrid");
  return (
    <>
      <article>
        <h2>Hybrid detector vs fixed threshold</h2>
        <p>
          Isolation Forest checks for unusual slowdowns against each service's healthy P95. Errors, timeouts and severe slowdowns trigger alerts directly. Run a fresh benchmark to replace the project models. Allow
          about one minute. Track progress in Simulator.
        </p>
        <button
          disabled={data.runs[0]?.state === "running"}
          onClick={() => act("/simulations", { scenario: "benchmark" })}
        >
          Train & evaluate
        </button>
      </article>
      {x ? (
        <article>
          <h2>Last benchmark · {new Date(x.at).toLocaleString()}</h2>
          <p>
            {x.train} training / {x.validation} validation / {x.test} test
            windows · P95 &gt; {x.threshold} ms or errors &gt; 5% · Top
            candidate correct {pct(x.top1)}
          </p>
          <Table
            heads="Detector|Precision|Recall|F1|Accuracy|FPR|TP / FP / TN / FN|Mean delay"
            rows={["forest", "fixed"].map((k) => {
              const a = x[k];
              return [
                k === "forest" && hybrid ? "hybrid" : k,
                ...[a.precision, a.recall, a.f1, a.accuracy, a.fpr].map(pct),
                [a.tp, a.fp, a.tn, a.fn].join(" / "),
                ms(a.meanDelayMs),
              ];
            })}
          />
          <Table
            heads={`Scenario|Injected target|First candidate|${hybrid ? "Hybrid" : "Forest"}|Fixed`}
            rows={x.results.map((r) => [
              r.scenario,
              r.target || "Healthy",
              r.top,
              r.forest ? "Alert" : "Clear",
              r.fixed ? "Alert" : "Clear",
            ])}
          />
        </article>
      ) : (
        <article>No completed benchmark yet.</article>
      )}
    </>
  );
}
function SettingsView({ p, act, data }) {
  return (
    <article>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = fields(e);
          act(
            "",
            { name: f.name, window: +f.window, threshold: +f.threshold },
            "PATCH",
          );
        }}
      >
        <label>
          Name
          <input required name="name" defaultValue={p.name} />
        </label>
        <label>
          Window (s)
          <input
            type="number"
            min="1"
            max="300"
            name="window"
            defaultValue={p.window}
          />
        </label>
        <label>
          Benchmark threshold (ms)
          <input
            type="number"
            name="threshold"
            min="1"
            max="60000"
            defaultValue={p.threshold}
          />
        </label>
        <button>Save settings</button>
      </form>
      <p>
        Chart buckets follow this setting. Live models always use one second to
        match training.
      </p>
      {data.ranked.map((x) => (
        <p key={x.service}>
          {x.service} · {x.version || x.status} · {x.samples || 0} fit samples
        </p>
      ))}
      <button
        className="quiet"
        onClick={() =>
          confirm("Invalidate the previous key?") &&
          act("", { rotate: true }, "PATCH")
        }
      >
        Rotate ingestion key
      </button>
      <button
        className="quiet"
        onClick={() =>
          confirm("Delete project, models, traces and runs permanently?") &&
          act("", undefined, "DELETE")
        }
      >
        Delete project
      </button>
    </article>
  );
}
export function Views(props) {
  const { section, data, act } = props;
  const { summary: s, series, ranked, services } = data;
  const view = {
    Simulator,
    Settings: SettingsView,
    Evaluation,
    Traces,
    Dependencies: MapView,
    Services,
  }[section];
  if (view) return React.createElement(view, props);
  if (!s)
    return (
      <article>
        <h2>Waiting for your first trace</h2>
        <p>
          Generate checkout traffic with the connected demo services or
          configure the Node SDK.
        </p>
        <Link to="/Simulator">Open simulator →</Link>
      </article>
    );
  const alerts = ranked.filter((x) => x.anomaly);
  if (section === "Anomalies")
    return (
      <>
        <article>
          <h2>{alerts.length} alerts in the latest observed window</h2>
          <p>
            {new Date(s.last).toLocaleString()} · 1 s ·{" "}
            <Link to="/Evaluation">Train models</Link>
          </p>
        </article>
        <Ranking rows={ranked} />
      </>
    );
  return (
    <>
      <div className="tiles">
        {[
          ["Requests", s.count],
          ["Services", services.length],
          ["Error rate", pct(s.errors)],
          ["P95 latency", ms(s.p95)],
          [
            "Anomalies · 1 s",
            ranked.some((x) => x.raw != null) ? alerts.length : "—",
          ],
        ].map(([k, v]) => (
          <article key={k}>
            {k}
            <b>{v}</b>
          </article>
        ))}
      </div>
      <div className="charts">
        <Chart
          series={series}
          k="count"
          title="Request volume"
          color="#6955ed"
        />
        <Chart
          series={series}
          k="p95"
          title="P95 latency · ms"
          color="#009a90"
        />
      </div>
      <Services data={data} />
      <article>
        <h2>Latest second · {time(s.last)}</h2>
        {ranked[0] && (
          <p>
            First candidate · {ranked[0].service} · {ms(ranked[0].self)} self.{" "}
            {ranked[0].advice}
          </p>
        )}
        <Link to="/Anomalies">Inspect ranking →</Link>
      </article>
    </>
  );
}
