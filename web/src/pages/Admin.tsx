import { Fragment } from "react";
import { PageHead } from "../components/Shell";
import { Card, ErrorBox } from "../components/ui";
import { Icon } from "../components/Icon";
import { useAsync } from "../lib/hooks";
import { api } from "../lib/api";
import { int, lakh, pct } from "../lib/format";
import { PEOPLE, ROLES, useApp } from "../lib/store";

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

export function Users() {
  const { meta } = useApp();
  return (
    <>
      <PageHead crumbs={[{ label: "Administration" }, { label: "Users and roles" }]} title="Users and roles"
        sub="Demo directory. Switch roles from the top bar to see each view; the server enforces the same rules on every request." />
      <Card title="People">
        <div className="tbl-wrap"><table className="t">
          <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col" className="r">Level</th></tr></thead>
          <tbody>{ROLES.map((r) => <tr key={r}><th scope="row">{PEOPLE[r][0]}</th><td>{r}</td><td className="r num">{meta?.roles?.[r] ?? "–"}</td></tr>)}</tbody>
        </table></div>
      </Card>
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
  const { meta, dark, toggleDark } = useApp();
  if (!meta) return <div className="skel" style={{ height: 300 }} />;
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
      <Card title="Appearance">
        <div className="spread" style={{ padding: 16 }}>
          <span>Dark theme</span>
          <button type="button" role="switch" aria-checked={dark} className={`switch${dark ? " on" : ""}`} onClick={toggleDark} aria-label="Dark theme" />
        </div>
      </Card>
    </>
  );
}
