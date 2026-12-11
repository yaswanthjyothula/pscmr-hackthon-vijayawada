import { useNavigate, Link } from "react-router-dom";
import { Logo, Wordmark } from "../components/Icon";
import { allowedPaths } from "../components/Shell";
import { PEOPLE, ROLES, useApp } from "../lib/store";
import type { Role } from "../lib/types";

/** Demo sign-in: there are no accounts or passwords in this proof of concept; you pick a role. */
export function SignIn() {
  const { role, setRole } = useApp();
  const nav = useNavigate();
  const go = (r: Role) => { setRole(r); nav(allowedPaths(r)[0] ?? "/app/notifications"); };
  return (
    <div style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", background: "var(--bg)" }} className="wi-grid">
      <main style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "48px 8vw", gap: 24 }}>
        <Link to="/" className="row" style={{ gap: 8 }}><Logo /><Wordmark /></Link>
        <div className="stack" style={{ gap: 6 }}>
          <h1 style={{ fontSize: 28, letterSpacing: "-0.02em" }}>Sign in to OpenChAIn</h1>
          <p className="t2">Demo mode: choose a role to continue. Each role sees only its pages, and the API enforces the same rules.</p>
        </div>
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
          {ROLES.map((r) => (
            <li key={r}>
              <button type="button" onClick={() => go(r)} className="card" style={{ width: "100%", textAlign: "left", padding: "12px 14px", cursor: "pointer", font: "inherit", color: "inherit", borderColor: r === role ? "var(--teal-bar)" : undefined, display: "flex", gap: 10, alignItems: "center" }}>
                <span className="avatar" aria-hidden="true">{PEOPLE[r][1]}</span>
                <span style={{ display: "flex", flexDirection: "column" }}><strong style={{ fontSize: 13 }}>{PEOPLE[r][0]}</strong><span className="muted" style={{ fontSize: 12 }}>{r}</span></span>
              </button>
            </li>
          ))}
        </ul>
        <p className="muted" style={{ fontSize: 12 }}>A production deployment would use your company single sign-on; access would be managed by the SAP or Super admin and every sign-in recorded in the audit log.</p>
      </main>
      <aside className="ld-alt" style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "48px 6vw", gap: 16, borderLeft: "1px solid var(--border)" }}>
        <span className="eyebrow">AI proposes · mathematics validates · humans decide</span>
        <h2 style={{ fontSize: 26, letterSpacing: "-0.02em" }}>From supplier alert to an approved recovery plan in minutes.</h2>
        <p className="t2">Three suppliers, two plants and three warehouses for VoltEdge Appliances, a fictional ceiling-fan maker.</p>
      </aside>
    </div>
  );
}
