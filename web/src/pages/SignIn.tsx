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
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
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
      const { error: err } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      // Same message whether or not the address has an account, so this form cannot be used to find accounts.
      if (err && /rate limit/i.test(err.message)) setError(authMessage(err));
      else { setNotice(`If ${email.trim()} has an OpenChAIn account, a reset link is on its way. Open it to choose a new password.`); setMode("signin"); }
    }
    setBusy(false);
  };

  const forgot = mode === "forgot";
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1 style={{ fontSize: 28, letterSpacing: "-0.02em" }}>{forgot ? "Reset your password" : "Sign in to OpenChAIn"}</h1>
        <p className="t2">
          {forgot
            ? "Enter your work email and we will send you a link to choose a new password."
            : "Use your work email. Accounts are created by an administrator, who also sets what you can see and approve."}
        </p>
      </div>
      <form onSubmit={submit} className="stack" style={{ gap: 14, maxWidth: 400 }}>
        <label className="stack" style={{ gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Email</span>
          <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {!forgot && (
          <label className="stack" style={{ gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Password</span>
            <input className="input" type="password" required autoComplete="current-password"
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        {error && <div role="alert" className="banner banner-red" style={{ fontSize: 13 }}><Icon name="warn" color="var(--red)" />{error}</div>}
        {notice && <div role="status" className="banner banner-green" style={{ fontSize: 13 }}><Icon name="checkCircle" color="var(--green)" />{notice}</div>}
        <button className="btn btn-primary" type="submit" disabled={busy} style={{ height: 40 }}>
          {busy ? (forgot ? "Sending…" : "Signing in…") : forgot ? "Send reset link" : "Sign in"}
        </button>
      </form>
      <p className="t2" style={{ fontSize: 13 }}>
        <button type="button" className="btn btn-ghost" style={{ height: "auto", padding: 0, color: "var(--teal)", fontWeight: 600 }}
          onClick={() => { setMode(forgot ? "signin" : "forgot"); setError(null); }}>
          {forgot ? "Back to sign in" : "Forgot your password?"}
        </button>
      </p>
      <p className="muted" style={{ fontSize: 12 }}>No account? Ask your OpenChAIn administrator for an invitation. Every sign-in is recorded in the audit log.</p>
    </>
  );
}

/** Opened from an invitation or password-reset email (Supabase puts a one-time session in the URL),
 * or by a signed-in person who wants to change their password. */
export function ResetPassword() {
  const { user, role, authEnabled, authReady, dark } = useApp();
  const nav = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) return setError("Use at least 10 characters.");
    if (password !== confirm) return setError("The two passwords do not match.");
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    const { error: err } = await sb.auth.updateUser({ password });
    setBusy(false);
    if (err) setError(authMessage(err));
    else setDone(true);
  };

  return (
    <div className={dark ? "oc dark" : "oc"} style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--bg)", padding: 24 }}>
      <main className="card" style={{ width: "min(440px, 100%)", padding: 28, display: "flex", flexDirection: "column", gap: 18 }}>
        <a href="/" className="row" style={{ gap: 8 }}><Logo /><Wordmark /></a>
        {!authReady ? <span className="muted" aria-busy="true">Loading…</span>
          : !authEnabled ? <p className="t2">Passwords are managed by sign-in, which is not enabled on this server.</p>
          : !user ? (
            <>
              <h1 style={{ fontSize: 24 }}>This link has expired</h1>
              <p className="t2">Invitation and reset links work once and expire after a while. Ask for a new one from the sign-in page.</p>
              <button className="btn btn-primary" type="button" onClick={() => nav("/signin")}>Go to sign in</button>
            </>
          ) : done ? (
            <>
              <h1 style={{ fontSize: 24 }}>Password saved</h1>
              <p className="t2">Use it the next time you sign in.</p>
              <button className="btn btn-primary" type="button" onClick={() => nav(allowedPaths(role)[0] ?? "/app/notifications", { replace: true })}>Continue to OpenChAIn</button>
            </>
          ) : (
            <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
              <h1 style={{ fontSize: 24 }}>Choose a password</h1>
              <p className="t2" style={{ margin: 0 }}>For {user.email}. At least 10 characters; a short phrase is easiest to remember.</p>
              <label className="stack" style={{ gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>New password</span>
                <input className="input" type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
              <label className="stack" style={{ gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>Repeat it</span>
                <input className="input" type="password" required minLength={10} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </label>
              {error && <div role="alert" className="banner banner-red" style={{ fontSize: 13 }}><Icon name="warn" color="var(--red)" />{error}</div>}
              <button className="btn btn-primary" type="submit" disabled={busy} style={{ height: 40 }}>{busy ? "Saving…" : "Save password"}</button>
            </form>
          )}
      </main>
    </div>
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
