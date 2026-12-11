import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Icon, Logo, Wordmark } from "../components/Icon";
import { allowedPaths } from "../components/Shell";
import { authMessage, supabase } from "../lib/auth";
import { PEOPLE, ROLES, useApp } from "../lib/store";
import type { Role } from "../lib/types";

/** Sign in with Supabase when the server has it configured; otherwise the demo role picker. */
export function SignIn() {
  const { authEnabled, authReady } = useApp();
  return (
    <div style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", background: "var(--bg)" }} className="wi-grid">
      <main style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "48px 8vw", gap: 24 }}>
        <a href="/" className="row" style={{ gap: 8 }}><Logo /><Wordmark /></a>
        {!authReady ? <span className="muted" aria-busy="true">Loading…</span> : authEnabled ? <AccountForm /> : <DemoPicker />}
      </main>
      <aside className="ld-alt" style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "48px 6vw", gap: 16, borderLeft: "1px solid var(--border)" }}>
        <span className="eyebrow">AI proposes · mathematics validates · humans decide</span>
        <h2 style={{ fontSize: 26, letterSpacing: "-0.02em" }}>From supplier alert to an approved recovery plan in minutes.</h2>
        <p className="t2">Three suppliers, two plants and three warehouses for VoltEdge Appliances, a fictional ceiling-fan maker.</p>
      </aside>
    </div>
  );
}

function AccountForm() {
  const { user, role } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from;
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Signed in (now or already): go to the page they asked for if their role allows it, else their start page.
  useEffect(() => {
    if (!user) return;
    const allowed = allowedPaths(role);
    nav(from && allowed.includes(from) ? from : allowed[0] ?? "/app/notifications", { replace: true });
  }, [user, role, from, nav]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const sb = supabase();
    if (!sb) return;
    setBusy(true); setError(null); setNotice(null);
    if (mode === "signin") {
      const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (err) setError(authMessage(err));
    } else {
      const { data, error: err } = await sb.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}/signin` },
      });
      if (err) setError(authMessage(err));
      else if (!data.session) {
        setNotice(`We sent a confirmation link to ${email.trim()}. Open it, then sign in here.`);
        setMode("signin"); setPassword("");
      }
    }
    setBusy(false);
  };

  const signup = mode === "signup";
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1 style={{ fontSize: 28, letterSpacing: "-0.02em" }}>{signup ? "Create your account" : "Sign in to OpenChAIn"}</h1>
        <p className="t2">
          {signup
            ? "New accounts start with view-only access. An administrator assigns your role."
            : "Use your work email. What you can see and approve depends on the role an administrator gave you."}
        </p>
      </div>
      <form onSubmit={submit} className="stack" style={{ gap: 14, maxWidth: 400 }} noValidate={false}>
        {signup && (
          <label className="stack" style={{ gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Full name</span>
            <input className="input" required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label className="stack" style={{ gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Email</span>
          <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="stack" style={{ gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Password</span>
          <input className="input" type="password" required minLength={8} autoComplete={signup ? "new-password" : "current-password"}
            value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby={signup ? "pw-hint" : undefined} />
          {signup && <span id="pw-hint" className="muted" style={{ fontSize: 12 }}>At least 8 characters.</span>}
        </label>
        {error && <div role="alert" className="banner banner-red" style={{ fontSize: 13 }}><Icon name="warn" color="var(--red)" />{error}</div>}
        {notice && <div role="status" className="banner banner-green" style={{ fontSize: 13 }}><Icon name="checkCircle" color="var(--green)" />{notice}</div>}
        <button className="btn btn-primary" type="submit" disabled={busy} style={{ height: 40 }}>
          {busy ? (signup ? "Creating account…" : "Signing in…") : signup ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="t2" style={{ fontSize: 13 }}>
        {signup ? "Already have an account? " : "New to OpenChAIn? "}
        <button type="button" className="btn btn-ghost" style={{ height: "auto", padding: 0, color: "var(--teal)", fontWeight: 600 }}
          onClick={() => { setMode(signup ? "signin" : "signup"); setError(null); setNotice(null); }}>
          {signup ? "Sign in" : "Create an account"}
        </button>
      </p>
      <p className="muted" style={{ fontSize: 12 }}>Every sign-in is recorded in the audit log. Nothing is written to ERP or any external system.</p>
    </>
  );
}

function DemoPicker() {
  const { role, setRole } = useApp();
  const nav = useNavigate();
  const go = (r: Role) => { setRole(r); nav(allowedPaths(r)[0] ?? "/app/notifications"); };
  return (
    <>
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
      <p className="muted" style={{ fontSize: 12 }}>Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY on the server to switch to real accounts.</p>
    </>
  );
}
