import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  NavLink,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Activity,
  LayoutDashboard,
  Layers3,
  GitBranch,
  Route,
  ScanLine,
  FlaskConical,
  ChartNoAxesCombined,
  Settings,
  LogOut,
  Plus,
} from "lucide-react";
import { Views, fields } from "./views";
import "@xyflow/react/dist/style.css";
import "./style.css";
const pages = {
  Overview: LayoutDashboard,
  Services: Layers3,
  Traces: Route,
  Dependencies: GitBranch,
  Anomalies: ScanLine,
  Simulator: FlaskConical,
  Evaluation: ChartNoAxesCombined,
  Settings,
};
function logout() {
  sessionStorage.clear();
  location.assign("/");
}
async function api(path, body, method = body ? "POST" : "GET") {
  const response = await fetch("/api/" + path, {
    method,
    headers: {
      authorization: "Bearer " + sessionStorage.token,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (response.status === 401 && sessionStorage.token) return logout();
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
function Brand() {
  return (
    <strong className="flex items-center gap-2 text-xl">
      <Activity color="#7968ff" />
      TraceIQ <small>AI</small>
    </strong>
  );
}
function Access() {
  const [signup, set] = useState(false),
    [error, fail] = useState("");
  return (
    <div className="gate">
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const data = await api(
              "auth/" + (signup ? "register" : "login"),
              fields(e),
            );
            sessionStorage.token = data.token;
            location.assign("/");
          } catch (e) {
            fail(e.message);
          }
        }}
      >
        <Brand />
        <h1>{signup ? "Create account" : "Welcome back"}</h1>
        <p>Follow checkout requests across your services.</p>
        <label>
          Email
          <input required name="email" type="email" />
        </label>
        <label>
          Password · 8–72 bytes
          <input name="password" minLength={8} type="password" required />
        </label>
        <button>{signup ? "Register" : "Sign in"}</button>
        <button type="button" className="quiet" onClick={() => set(!signup)}>
          {signup ? "Sign in" : "Create account"}
        </button>
        <p role="alert">{error}</p>
      </form>
    </div>
  );
}
function Workspace() {
  const [projects, list] = useState([]),
    [id, select] = useState(sessionStorage.project || ""),
    [data, set] = useState(),
    [error, fail] = useState(""),
    [key, reveal] = useState(""),
    [minutes, range] = useState(15),
    [revision, reload] = useState(0),
    [notice, tell] = useState("");
  const navigate = useNavigate(),
    [, page = "Overview", detail] = useLocation().pathname.split("/");
  const section = pages[page] ? page : "Overview";
  const p = projects.find((x) => x._id === id);
  function choose(v) {
    sessionStorage.project = v;
    select(v);
    set(null);
    reveal("");
    tell("");
    navigate("/Overview");
  }
  useEffect(() => {
    api("projects")
      .then((xs) => {
        list(xs);
        if (!id && xs.length) choose(xs[0]._id);
      })
      .catch((e) => fail(e.message));
  }, [revision]);
  const base = "projects/" + id;
  useEffect(() => {
    if (!p) return;
    let live = true,
      timer;
    async function poll() {
      try {
        const x = await api(base + "/overview?minutes=" + minutes);
        if (live) set({ ...x, updated: Date.now() });
      } catch (e) {
        if (live) fail(e.message);
      }
      if (live) timer = setTimeout(poll, 4000);
    }
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, !!p, minutes, revision]);
  async function act(path, body, method) {
    try {
      const result = await api(
        path === "new" ? "projects" : base + path,
        body,
        method,
      );
      if (path === "new") choose(result._id);
      if (method === "DELETE") choose("");
      if (result.key) reveal(result.key);
      tell(
        path === "/simulations"
          ? "Workload started"
          : path === "/stop"
            ? "Stop requested"
            : "Project updated",
      );
      reload((x) => x + 1);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <div className="shell">
      <aside>
        <Brand />
        <select
          aria-label="Project"
          value={id}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">Create project</option>
          {projects.map((x) => (
            <option key={x._id} value={x._id}>
              {x.name}
            </option>
          ))}
        </select>
        <nav>
          {Object.entries(pages).map(([name, Icon]) => (
            <NavLink
              key={name}
              to={"/" + name}
              className={section === name ? "active" : ""}
            >
              <Icon size={17} />
              {name}
            </NavLink>
          ))}
        </nav>
        <button
          className="quiet"
          onClick={() => {
            const name = prompt("New project name");
            if (name) act("new", { name });
          }}
        >
          <Plus size={16} />
          New project
        </button>
        <button className="quiet" onClick={logout}>
          <LogOut size={16} />
          Sign out
        </button>
      </aside>
      <main>
        <header>
          <div>
            <p>Workspace / {p?.name || "Setup"}</p>
            <h1>{p ? section : "Connect a project"}</h1>
          </div>
          {p && (
            <div className="flex items-center gap-3">
              <small>
                Updated{" "}
                {data ? new Date(data.updated).toLocaleTimeString() : "…"}
              </small>
              <select
                aria-label="Time range"
                value={minutes}
                onChange={(e) => range(e.target.value)}
              >
                {[5, 15, 60, 360, 1440].map((m) => (
                  <option key={m} value={m}>
                    Last{" "}
                    {m < 60
                      ? m + " min"
                      : m === 60
                        ? "1 hour"
                        : m / 60 + " hours"}
                  </option>
                ))}
              </select>
            </div>
          )}
        </header>
        {(error || notice) && (
          <button
            role="status"
            className="quiet"
            onClick={() => {
              fail("");
              tell("");
            }}
          >
            {error || notice} ×
          </button>
        )}
        {key && (
          <article>
            Save this ingestion key now. It appears only once.<pre>{key}</pre>
            Use the SDK with this key or open Simulator for the built-in demo.{" "}
            <button onClick={() => reveal("")}>Dismiss</button>
          </article>
        )}
        {!p ? (
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              act("new", fields(e));
            }}
          >
            <h2>Start monitoring</h2>
            <label>
              Project name
              <input name="name" required maxLength={60} />
            </label>
            <button>Create project</button>
          </form>
        ) : !data ? (
          <article>Reading spans…</article>
        ) : (
          <>
            {data.limited && <article>Showing the newest 6,000 spans.</article>}
            <Views
              key={id + section + detail + location.search}
              {...{ section, detail, data, p, act }}
              read={(path) => api(base + path)}
            />
          </>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    {sessionStorage.token ? <Workspace /> : <Access />}
  </BrowserRouter>,
);
