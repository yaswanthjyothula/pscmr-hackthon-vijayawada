import { Fragment, useCallback, useEffect, useState } from "react";
import { PageHead } from "../components/Shell";
import { Card, ErrorBox } from "../components/ui";
import { Icon } from "../components/Icon";
import { useAsync } from "../lib/hooks";
import { api } from "../lib/api";
import { int, lakh, pct } from "../lib/format";
import { PEOPLE, ROLES, roleCode, useApp } from "../lib/store";
import { supabase } from "../lib/auth";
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

interface ProfileRow { id: string; email: string; full_name: string; role: Role; created_at: string }

/** Real accounts (Supabase). Row-level security returns all rows only to admins and lets only admins update. */
function Accounts() {
  const { user, role, profilesTick } = useApp();
  const isAdmin = "DS".includes(roleCode(role));
  const [rows, setRows] = useState<ProfileRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    if (!sb) return;
    const { data, error: err } = await sb.from("profiles").select("id,email,full_name,role,created_at").order("created_at");
    if (err) setError(err.message); else setRows((data ?? []) as ProfileRow[]);
  }, []);
  useEffect(() => { load(); }, [load, profilesTick]);

  const change = async (r: ProfileRow, next: Role) => {
    const sb = supabase();
    if (!sb || next === r.role) return;
    setError(null); setSaved(null);
    const { data, error: err } = await sb.from("profiles").update({ role: next }).eq("id", r.id).select("id");
    if (err) setError(err.message);
    else if (!data?.length) setError("Not saved: only SAP admin or Super admin can change roles.");
    else { setSaved(`${r.full_name || r.email} is now ${next}. Synced in real time.`); load(); }
  };

  return (
    <Card title="People" sub={isAdmin ? "Change a role to change what that person can see and approve." : "You can see your own account. Administrators manage roles."}>
      {error && <div role="alert" className="banner banner-red" style={{ margin: 16, fontSize: 13 }}><Icon name="warn" color="var(--red)" />{error}</div>}
      {saved && <div role="status" className="banner banner-green" style={{ margin: 16, fontSize: 13 }}><Icon name="checkCircle" color="var(--green)" />{saved}</div>}
      {!rows ? <div className="skel" style={{ height: 120, margin: 16 }} /> : (
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Joined</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.full_name || "–"}{r.id === user?.userId ? <span className="muted"> (you)</span> : null}</th>
              <td>{r.email}</td>
              <td>{isAdmin && r.id !== user?.userId ? (
                <select className="input" style={{ height: 32, width: 220 }} aria-label={`Role for ${r.full_name || r.email}`}
                  value={r.role} onChange={(e) => change(r, e.target.value as Role)}>
                  {ROLES.map((x) => <option key={x}>{x}</option>)}
                </select>
              ) : r.role}</td>
              <td className="num">{r.created_at.slice(0, 10)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Card>
  );
}

export function Users() {
  const { meta, authEnabled } = useApp();
  return (
    <>
      <PageHead crumbs={[{ label: "Administration" }, { label: "Users and roles" }]} title="Users and roles"
        sub={authEnabled
          ? "Accounts from sign-in. New accounts start as Viewer; the server and the database enforce every role on every request."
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
