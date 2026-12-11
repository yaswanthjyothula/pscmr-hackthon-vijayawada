import { useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { ROLES, roleCode, teamOf, useApp } from "../lib/store";
import type { Role } from "../lib/types";
import { nodeName } from "../lib/format";
import { Icon, Logo, Wordmark, type IconName } from "./Icon";

type NavDef = [IconName, string, string, string]; // icon, label, path, role codes allowed
const NAV: { title: string; items: NavDef[] }[] = [
  { title: "Planner workspace", items: [
    ["ct", "Control tower", "/app/control-tower", "PHSAXD"],
    ["disruption", "Disruptions", "/app/disruption", "PHSA"],
    ["map", "Network map", "/app/network", "PHSX"],
    ["agents", "Agent workspace", "/app/agents", "PHSA"],
    ["plans", "Plan options", "/app/plans", "PHSA"],
    ["whatif", "What-if scenarios", "/app/what-if", "PHS"],
    ["compare", "Compare methods", "/app/compare", "PHSA"],
  ] },
  { title: "Execution & oversight", items: [
    ["tasks", "Execution tasks", "/app/tasks", "PHSX"],
    ["data", "Stock update", "/app/stock", "PHSXD"],
    ["approvals", "Approvals inbox", "/app/approvals", "HS"],
    ["audit", "Audit log", "/app/audit", "PHSAD"],
    ["notifications", "Notifications", "/app/notifications", "PHSAXDV"],
    ["viewer", "Viewer dashboard", "/app/viewer", "HSV"],
  ] },
  { title: "Administration", items: [
    ["data", "Data sources", "/app/data", "SD"],
    ["users", "Users and roles", "/app/users", "SD"],
    ["policies", "Policies", "/app/policies", "SH"],
    ["settings", "System settings", "/app/settings", "SD"],
  ] },
];

export const allowedPaths = (role: Role) =>
  NAV.flatMap((g) => g.items).filter((i) => i[3].includes(roleCode(role))).map((i) => i[2]);

/** Live counters for the sidebar badges (shared from AppProvider via Supabase Realtime + fallback). */
export function useCounts() {
  const { role, runs, tasks } = useApp();
  const team = teamOf(role);
  const openTasks = tasks.filter((t) => t.status !== "DONE" && (!team || t.team === team)).length;
  const awaitingHead = runs.filter((r) => r.status === "AWAITING_HEAD").length;
  const awaiting = runs.filter((r) => r.status === "AWAITING_APPROVAL").length;
  return { runs, tasks, openTasks, awaitingHead, awaiting, notifications: awaiting + awaitingHead + openTasks };
}

function Sidebar({ counts }: { counts: ReturnType<typeof useCounts> }) {
  const { role, meta, authEnabled, realtimeStatus } = useApp();
  const code = roleCode(role);
  const count: Record<string, number> = {
    "/app/tasks": counts.openTasks, "/app/approvals": counts.awaitingHead, "/app/notifications": counts.notifications,
    "/app/disruption": counts.awaiting,
  };
  const liveSync = authEnabled && realtimeStatus === "subscribed" && !!meta?.sync?.tables_ready;
  const syncLabel = !authEnabled
    ? "Offline demo mode"
    : liveSync
      ? "Supabase Realtime live"
      : meta?.sync?.enabled && !meta?.sync?.tables_ready
        ? "Supabase auth · run sync SQL"
        : "Supabase syncing (polling)";
  return (
    <nav aria-label="Main" className="sidebar">
      <a href="/" className="brand"><Logo /><Wordmark /></a>
      <div className="tenant">
        <span className="tenant-mark">VE</span>
        <span className="tenant-txt"><span className="tenant-name">VoltEdge Appliances</span><span className="muted" style={{ fontSize: 11 }}>Ceiling fans · India</span></span>
      </div>
      {NAV.map((g) => {
        const items = g.items.filter((i) => i[3].includes(code));
        if (!items.length) return null;
        return (
          <div key={g.title} className="nav-group">
            <span className="eyebrow" style={{ padding: "4px 10px" }}>{g.title}</span>
            {items.map(([icon, label, path]) => (
              <NavLink key={path} to={path} className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
                <Icon name={icon} />
                <span>{label}</span>
                {count[path] ? <span className="nav-count">{count[path]}</span> : null}
              </NavLink>
            ))}
          </div>
        );
      })}
      <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="agents-status">
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--teal)" }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--teal-bar)" }} />Agents online · 5 of 5
          </span>
          <span style={{ fontSize: 11, color: "var(--text-2)" }}>
            MILP · CBC/HiGHS · LLM {meta?.llm_available ? "explanations on" : "off (templates)"}
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: liveSync ? "var(--teal)" : "var(--text-3)" }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: liveSync ? "var(--green)" : authEnabled ? "var(--amber)" : "var(--text-3)" }} />
            {syncLabel}
          </span>
        </div>
        <span style={{ fontSize: 11, color: "var(--text-3)", padding: "0 4px" }}>Viewing as <strong style={{ color: "var(--text-2)" }}>{role}</strong></span>
      </div>
    </nav>
  );
}

function Topbar({ notifications }: { notifications: number }) {
  const { role, setRole, dark, toggleDark, person, initials, run, scenarioId, authEnabled, signOut } = useApp();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const scen = run?.scenario;
  const d = scen?.disruptions?.[0];
  const active = d && run && run.status !== "APPROVED" && run.status !== "REJECTED";
  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const s = q.trim().toLowerCase();
    if (!s) return;
    if (/^pl-|plan|option/.test(s)) nav("/app/plans");
    else if (/audit|log|hash/.test(s)) nav("/app/audit");
    else if (/task/.test(s)) nav("/app/tasks");
    else if (/s[123]|supplier|p[12]|dc[123]|lane|map/.test(s)) nav("/app/network");
    else if (/agent|proposal/.test(s)) nav("/app/agents");
    else nav("/app/control-tower");
  };
  return (
    <header className="topbar">
      <form role="search" onSubmit={search} style={{ position: "relative", flex: "1 1 280px", maxWidth: 420 }}>
        <label htmlFor="oc-search" className="sr-only">Search</label>
        <Icon name="search" size={16} stroke={2} color="var(--text-3)" style={{ position: "absolute", left: 12, top: 11 }} />
        <input id="oc-search" className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Search plans, suppliers, SKUs, tasks…" style={{ paddingLeft: 36, background: "var(--surface-2)" }} />
      </form>
      {active ? (
        <Link className="dpill" to="/app/disruption"><span className="dot-pulse" />1 active disruption · {nodeName(d.supplier_id)} · {scen?.id ?? scenarioId}</Link>
      ) : null}
      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {!authEnabled && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-3)" }}>
            <span>Demo role</span>
            <select className="input" style={{ width: 200, height: 34 }} value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
        )}
        <button className="icon-btn" type="button" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={toggleDark}>
          <Icon name={dark ? "sun" : "moon"} />
        </button>
        <Link className="icon-btn" to="/app/notifications" aria-label={`Notifications, ${notifications} unread`}>
          <Icon name="notifications" />
          {notifications > 0 && <span className="badge-dot">{notifications > 9 ? "9+" : notifications}</span>}
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 10, paddingLeft: 8, borderLeft: "1px solid var(--border)" }}>
          <span className="avatar">{initials}</span>
          <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.25 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{person}</span>
            <span className="role-badge" style={{ height: 18, fontSize: 10 }}>{role}</span>
          </span>
          {authEnabled && (
            <Link className="btn btn-ghost" style={{ height: 32, padding: "0 10px" }} to="/reset-password">Password</Link>
          )}
          {authEnabled && (
            <button type="button" className="btn btn-ghost" style={{ height: 32, padding: "0 10px" }}
              onClick={async () => { await signOut(); nav("/signin"); }}>Sign out</button>
          )}
        </div>
      </div>
    </header>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { dark, toast } = useApp();
  const counts = useCounts();
  return (
    <div className={`oc app${dark ? " dark" : ""}`}>
      <a href="#main" className="skip-link">Skip to content</a>
      <Sidebar counts={counts} />
      <div className="app-main">
        <Topbar notifications={counts.notifications} />
        <main id="main" className="page">{children}</main>
      </div>
      {toast && (
        <div role="status" className="toast toast-float">
          <Icon name="checkCircle" size={20} stroke={2.2} />
          <span style={{ display: "flex", flexDirection: "column" }}>
            <strong>{toast.title}</strong>
            {toast.sub && <span style={{ opacity: 0.8, fontSize: 12 }}>{toast.sub}</span>}
          </span>
          {toast.link && <Link to={toast.link.to} style={{ color: "inherit", textDecoration: "underline", marginLeft: 8, whiteSpace: "nowrap" }}>{toast.link.label}</Link>}
        </div>
      )}
    </div>
  );
}

export function PageHead({ crumbs, title, sub, actions, chips }: {
  crumbs?: { label: string; to?: string }[]; title: string; sub?: ReactNode; actions?: ReactNode; chips?: ReactNode;
}) {
  return (
    <>
      {crumbs && (
        <nav aria-label="Breadcrumb" style={{ fontSize: 12, color: "var(--text-3)" }}>
          {crumbs.map((c, i) => (
            <span key={i}>
              {i > 0 && " / "}
              {c.to ? <Link to={c.to} style={{ color: "var(--text-3)" }}>{c.label}</Link> : <span style={{ color: "var(--text-2)" }}>{c.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <div className="page-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h1 className="h1">{title}</h1>{chips}
          </div>
          {sub && <p className="t2">{sub}</p>}
        </div>
        {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div>}
      </div>
    </>
  );
}
