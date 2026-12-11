import { Fragment, useState } from "react";
import { PageHead } from "../components/Shell";
import { Card, ErrorBox } from "../components/ui";
import { Icon } from "../components/Icon";
import { useAsync } from "../lib/hooks";
import { api } from "../lib/api";
import { dateTimeOf, int, lakh, pct } from "../lib/format";
import { PEOPLE, ROLES, roleCode, useApp } from "../lib/store";
import type { Role } from "../lib/types";

const ConfigNote = () => (
  <div className="banner banner-teal" style={{ fontSize: 13 }}>
    <Icon name="info" color="var(--teal)" />All tunable values live in <span className="code">config.yaml</span> and the generated CSVs, never in code. Edit the file and restart the API; the config hash in the audit log changes so every decision stays traceable.
  </div>
);

export function DataSources() {
  const { seed } = useApp();
  const { data, error, loading } = useAsync(() => api.dataSources(seed), [seed]);
  return (
    <>
      <PageHead crumbs={[{ label: "Administration" }, { label: "Data sources" }]} title="Data sources"
        sub={`Synthetic, reproducible input files for seed ${seed}. The same seed and config always give the same bytes and hash.`} />
      <div className="banner banner-amber" style={{ fontSize: 13 }}><Icon name="info" color="var(--amber)" />Proof of concept: no ERP, WMS or supplier feed is connected, and OpenChAIn never writes to any external system.</div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Card title="Input files" sub={data ? `Data hash ${data.data_hash.slice(0, 16)}… · ${data.dir}` : undefined}>
        {loading ? <div className="skel" style={{ height: 200, margin: 16 }} /> : (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">File</th><th scope="col" className="r">Rows</th><th scope="col" className="r">Size</th><th scope="col">SHA-256</th></tr></thead>
            <tbody>{data?.files.map((f) => <tr key={f.file}><th scope="row" className="code">{f.file}</th><td className="r num">{int(f.rows)}</td><td className="r num">{f.bytes != null ? `${(f.bytes / 1024).toFixed(1)} KB` : "–"}</td><td className="code">{f.sha256.slice(0, 20)}…</td></tr>)}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}

const MATRIX: [string, string][] = [
  ["Run agents and see options", "PHS"], ["Approve within the planner limit", "PHS"], ["Approve above the limit", "HS"],
  ["Update execution tasks", "PHSX"], ["Read the audit log", "PHSAD"], ["Manage data, users and settings", "SD"], ["Viewer dashboard", "HSV"],
];

/** Real accounts, managed through the server (Supabase admin API with the secret key, never in the browser).
 * Admins invite people, change roles and deactivate accounts; everyone else sees only their own account. */
function Accounts() {
  const { user, role, profilesTick, showToast } = useApp();
  const isAdmin = "DS".includes(roleCode(role));
  const { data, error, loading, reload } = useAsync(() => (isAdmin ? api.adminUsers() : Promise.resolve([])), [isAdmin, profilesTick]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [inv, setInv] = useState({ email: "", full_name: "", role: "Viewer" as Role });

  const act = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id); setErr(null);
    try { await fn(); showToast({ title: done, sub: "Logged in the audit trail" }); reload(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  };
  const invite = (e: React.FormEvent) => {
    e.preventDefault();
    act("invite", () => api.inviteUser({ ...inv, email: inv.email.trim(), full_name: inv.full_name.trim() }),
      `Invitation sent to ${inv.email.trim()}`).then(() => setInv({ email: "", full_name: "", role: "Viewer" }));
  };

  if (!isAdmin) {
    return (
      <Card title="Your account">
        <dl className="kv" style={{ padding: 16, margin: 0 }}>
          <dt>Name</dt><dd>{user?.name}</dd><dt>Email</dt><dd>{user?.email}</dd><dt>Role</dt><dd>{role}</dd>
        </dl>
        <p className="muted" style={{ padding: "0 16px 16px", fontSize: 13 }}>Administrators manage accounts and roles.</p>
      </Card>
    );
  }
  return (
    <>
      <Card title="Invite someone" sub="They get an email link to choose their own password. Nobody else ever sees it.">
        <form onSubmit={invite} className="row" style={{ gap: 10, padding: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label className="stack" style={{ gap: 4 }}><span className="lbl">Full name</span>
            <input className="input" required maxLength={80} style={{ width: 200 }} value={inv.full_name} onChange={(e) => setInv({ ...inv, full_name: e.target.value })} /></label>
          <label className="stack" style={{ gap: 4 }}><span className="lbl">Work email</span>
            <input className="input" type="email" required maxLength={254} style={{ width: 240 }} value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></label>
          <label className="stack" style={{ gap: 4 }}><span className="lbl">Role</span>
            <select className="input" style={{ width: 220 }} value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value as Role })}>
              {ROLES.map((x) => <option key={x}>{x}</option>)}
            </select></label>
          <button className="btn btn-primary" type="submit" disabled={busy === "invite"}>{busy === "invite" ? "Sending…" : "Send invitation"}</button>
        </form>
      </Card>
      <Card title="People" sub="Role changes apply within 15 seconds. Deactivating blocks sign-in and every API call at once; history is kept.">
        {(err || error) && <div role="alert" className="banner banner-red" style={{ margin: 16, fontSize: 13 }}><Icon name="warn" color="var(--red)" />{err || error}</div>}
        {loading && !data ? <div className="skel" style={{ height: 120, margin: 16 }} /> : (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Last sign-in</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{(data ?? []).map((r) => {
              const me = r.id === user?.userId;
              return (
                <tr key={r.id} style={r.active ? undefined : { opacity: 0.6 }}>
                  <th scope="row">{r.full_name || "–"}{me ? <span className="muted"> (you)</span> : null}</th>
                  <td>{r.email}</td>
                  <td>{!me && r.active ? (
                    <select className="input" style={{ height: 32, width: 220 }} aria-label={`Role for ${r.full_name || r.email}`} disabled={busy === r.id}
                      value={r.role} onChange={(e) => act(r.id, () => api.setUserRole(r.id, e.target.value), `${r.full_name || r.email} is now ${e.target.value}`)}>
                      {ROLES.map((x) => <option key={x}>{x}</option>)}
                    </select>
                  ) : r.role}</td>
                  <td>{!r.active ? <span className="chip chip-bad">Deactivated</span> : r.invited ? <span className="chip chip-warn">Invited</span> : <span className="chip chip-ok">Active</span>}</td>
                  <td className="num">{r.last_sign_in_at ? dateTimeOf(r.last_sign_in_at) : "–"}</td>
                  <td>{!me && (
                    <button type="button" className="btn btn-outline btn-sm" disabled={busy === r.id}
                      onClick={() => {
                        if (r.active && !window.confirm(`Deactivate ${r.full_name || r.email}? They will be signed out of OpenChAIn and cannot sign in until reactivated.`)) return;
                        act(r.id, () => api.setUserActive(r.id, !r.active), `${r.full_name || r.email} ${r.active ? "deactivated" : "reactivated"}`);
                      }}>{r.active ? "Deactivate" : "Reactivate"}</button>
                  )}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}

export function Users() {
  const { meta, authEnabled } = useApp();
  return (
    <>
      <PageHead crumbs={[{ label: "Administration" }, { label: "Users and roles" }]} title="Users and roles"
        sub={authEnabled
          ? "Accounts are created by invitation only. The server and the database enforce every role on every request."
          : "Demo directory. Switch roles from the top bar to see each view; the server enforces the same rules on every request."} />
      {authEnabled ? <Accounts /> : <Card title="People">
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col" className="r">Level</th></tr></thead>
          <tbody>{ROLES.map((r) => <tr key={r}><th scope="row">{PEOPLE[r][0]}</th><td>{r}</td><td className="r num">{meta?.roles?.[r] ?? "–"}</td></tr>)}</tbody>
        </table></div>
      </Card>}
      <Card title="Permission matrix">
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th scope="col">Permission</th>{["Planner", "Head", "Super admin", "Auditor", "Execution", "SAP admin", "Viewer"].map((h) => <th key={h} scope="col" style={{ textAlign: "center" }}>{h}</th>)}</tr></thead>
          <tbody>{MATRIX.map(([p, codes]) => (
            <tr key={p}><th scope="row">{p}</th>{"PHSAXDV".split("").map((c) => <td key={c} style={{ textAlign: "center" }}>{codes.includes(c) ? <Icon name="check" size={16} stroke={2.5} color="var(--green)" /> : <span className="muted">–</span>}</td>)}</tr>
          ))}</tbody>
        </table></div>
        <p className="muted" style={{ padding: "10px 16px", fontSize: 12 }}>Agents hold level 3–4 permissions: they read data and propose; they cannot approve or write anywhere. Columns: planner, head, super admin, auditor, execution teams, SAP admin, viewer.</p>
      </Card>
    </>
  );
}

export function Policies() {
  const { meta } = useApp();
  if (!meta) return <div className="skel" style={{ height: 300 }} />;
  return (
    <>
      <PageHead crumbs={[{ label: "Administration" }, { label: "Policies" }]} title="Policies" sub="Approval limits, service targets and cost assumptions used by the optimizer and the simulator." />
      <ConfigNote />
      <div className="grid-2">
        <Card title="Approval">
          <dl className="kv" style={{ padding: 16, margin: 0 }}>
            <dt>Planner spend limit</dt><dd className="num">{lakh(meta.spend_limit_inr)}</dd>
            <dt>Above the limit</dt><dd>Supply chain head approves</dd>
            <dt>Rejection</dt><dd>Reason required, logged</dd>
            <dt>Execution</dt><dd>Tasks only; nothing written to ERP</dd>
          </dl>
        </Card>
        <Card title="Service targets">
          <dl className="kv" style={{ padding: 16, margin: 0 }}>
            {Object.entries(meta.service_targets).map(([k, v]) => <Fragment key={k}><dt>{k === "KEY" ? "Key accounts" : "Standard customers"}</dt><dd className="num">{pct(v)}</dd></Fragment>)}
          </dl>
        </Card>
      </div>
      <Card title="Cost assumptions">
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th scope="col">Parameter</th><th scope="col" className="r">Value (₹)</th></tr></thead>
          <tbody>{Object.entries(meta.costs).map(([k, v]) => <tr key={k}><th scope="row">{k.replace(/_/g, " ")}</th><td className="r num">{v}</td></tr>)}</tbody>
        </table></div>
      </Card>
    </>
  );
}

export function Settings() {
  const { meta, dark, toggleDark, authEnabled, realtimeStatus } = useApp();
  if (!meta) return <div className="skel" style={{ height: 300 }} />;
  const tablesReady = !!meta.sync?.tables_ready;
  return (
    <>
      <PageHead crumbs={[{ label: "Administration" }, { label: "System settings" }]} title="System settings" sub="Runtime configuration of this OpenChAIn instance." />
      <ConfigNote />
      <div className="grid-2">
        <Card title="Language model">
          <dl className="kv" style={{ padding: 16, margin: 0 }}>
            <dt>Status</dt><dd>{meta.llm_available ? <span className="chip chip-ok">Connected</span> : <span className="chip chip-warn">No key: template explanations</span>}</dd>
            <dt>Model</dt><dd className="code">{meta.llm_model}</dd>
            <dt>Key source</dt><dd>Environment variable <span className="code">LLM_API_KEY</span> (never stored or logged)</dd>
            <dt>Role</dt><dd>Writes rationale text only; a number-checker verifies every figure against tool output</dd>
          </dl>
        </Card>
        <Card title="Optimizer and simulator">
          <dl className="kv" style={{ padding: 16, margin: 0 }}>
            {Object.entries(meta.solver ?? {}).map(([k, v]) => <Fragment key={k}><dt>{k.replace(/_/g, " ")}</dt><dd className="num">{String(v)}</dd></Fragment>)}
            <dt>Horizon</dt><dd className="num">{meta.horizon_days} days from {meta.calendar_start}</dd>
            <dt>Config hash</dt><dd className="code">{meta.config_hash.slice(0, 16)}…</dd>
          </dl>
        </Card>
      </div>
      <Card title="Supabase & real-time sync">
        <dl className="kv" style={{ padding: 16, margin: 0 }}>
          <dt>Sign-in</dt><dd>{authEnabled ? <span className="chip chip-ok">Connected</span> : <span className="chip chip-warn">Offline demo mode</span>}</dd>
          <dt>Project URL</dt><dd className="code">{meta.auth?.url || "Not configured"}</dd>
          <dt>Database sync</dt><dd>{meta.sync?.enabled ? (tablesReady ? <span className="chip chip-ok">Runs, tasks & audit synced</span> : <span className="chip chip-warn">Run migration 20261211000002_realtime_sync.sql</span>) : <span className="chip chip-warn">Secret key not configured</span>}</dd>
          <dt>Realtime stream</dt><dd>{realtimeStatus === "subscribed" ? <span className="chip chip-ok">Subscribed</span> : <span className="chip chip-n">{realtimeStatus}</span>}</dd>
        </dl>
      </Card>
      <Card title="Appearance">
        <div className="spread" style={{ padding: 16 }}>
          <span>Dark theme</span>
          <button type="button" role="switch" aria-checked={dark} className={`switch${dark ? " on" : ""}`} onClick={toggleDark} aria-label="Dark theme" />
        </div>
      </Card>
    </>
  );
}
