import { useMemo, useRef, useState } from "react";
import { PageHead } from "../components/Shell";
import { Card, Empty, ErrorBox } from "../components/ui";
import { Icon } from "../components/Icon";
import { useAsync } from "../lib/hooks";
import { api } from "../lib/api";
import { dateTimeOf, int } from "../lib/format";
import { roleCode, useApp } from "../lib/store";
import type { Role, StockRow } from "../lib/types";

const TEMPLATE_HEADER = "node_id,sku,counted,blocked,note";

/** Sites this role may count, mirroring api/stock.py (the server enforces it; this only shapes the form). */
function mySites(role: Role, rows: StockRow[], serverMine: string[] | null): Set<string> {
  if (serverMine) return new Set(serverMine);
  if (role === "Super admin" || role === "SAP admin") return new Set(rows.map((r) => r.node_id));
  if (role === "Execution – Warehouse") return new Set(rows.filter((r) => r.node_type === "DC").map((r) => r.node_id));
  if (role === "Execution – Plant") return new Set(rows.filter((r) => r.node_type === "PLANT").map((r) => r.node_id));
  return new Set();
}

type Draft = Record<string, { counted: string; blocked: string; note: string }>;
const key = (r: { node_id: string; sku: string }) => `${r.node_id}|${r.sku}`;

function ageText(days: number) {
  return days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

export function Stock() {
  const { role, person, showToast, stockTick } = useApp();
  const pos = useAsync(() => api.stock(), [stockTick]);
  const hist = useAsync(() => api.stockHistory(30), [stockTick]);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = pos.data?.rows ?? [];
  const staleAfter = pos.data?.stale_after_days ?? 2;
  const mine = useMemo(() => mySites(role, rows, pos.data?.my_nodes ?? null), [role, rows, pos.data]);
  const editable = rows.filter((r) => mine.has(r.node_id));
  const canCount = editable.length > 0;
  const isPlanner = "PHS".includes(roleCode(role));

  const counted = rows.filter((r) => r.count);
  const stale = counted.filter((r) => (r.count?.age_days ?? 0) > staleAfter);
  const flagged = counted.filter((r) => r.count?.flags.length);

  const set = (r: StockRow, field: "counted" | "blocked" | "note", v: string) =>
    setDraft((d) => ({ ...d, [key(r)]: { ...(d[key(r)] ?? { counted: "", blocked: "", note: "" }), [field]: v } }));

  const filled = editable.filter((r) => (draft[key(r)]?.counted ?? "").trim() !== "");

  const after = (title: string, saved: { saved: number; flagged: number; batch_id: string }) => {
    showToast({ title, sub: `${saved.batch_id} · ${saved.saved} row${saved.saved === 1 ? "" : "s"}${saved.flagged ? ` · ${saved.flagged} flagged as a large change` : ""} · logged in the audit trail` });
    setErrors([]);
    pos.reload(); hist.reload();
  };

  const save = async () => {
    setBusy(true); setErrors([]);
    try {
      const entries = filled.map((r) => {
        const d = draft[key(r)];
        return { node_id: r.node_id, sku: r.sku, counted: Number(d.counted), blocked: d.blocked.trim() ? Number(d.blocked) : 0, note: d.note.trim() || null };
      });
      const res = await api.saveStock({ entries, planner: person, role });
      setDraft({});
      after("Stock counts saved", res);
    } catch (e) {
      setErrors((e as Error).message.split("\n"));
    } finally { setBusy(false); }
  };

  const upload = async (f: File) => {
    setBusy(true); setErrors([]);
    try {
      const res = await api.uploadStockCsv({ csv: await f.text(), planner: person, role });
      after(`${f.name} uploaded`, res);
    } catch (e) {
      setErrors((e as Error).message.split("\n"));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const template = () => {
    const body = [TEMPLATE_HEADER, ...editable.map((r) => `${r.node_id},${r.sku},,0,`)].join("\n") + "\n";
    const url = URL.createObjectURL(new Blob([body], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "stock_count_template.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHead crumbs={[{ label: "Execution & oversight" }, { label: "Stock update" }]} title="Stock update"
        sub={canCount
          ? "Enter the physical count for your sites. Usable stock is counted minus blocked (damaged, on hold). Planner runs use the latest counts; every save is logged in the audit trail."
          : "Latest physical counts from warehouse and plant staff. Planner runs can use these instead of the generated inventory."} />
      {pos.error && <ErrorBox>{pos.error}</ErrorBox>}

      <div className="grid-kpi">
        <div className="card kpi"><span className="kpi-label">Sites you can count</span><span className="kpi-val num">{new Set(editable.map((r) => r.node_id)).size}</span></div>
        <div className="card kpi"><span className="kpi-label">Items with a count</span><span className="kpi-val num">{counted.length}<span className="kpi-unit"> of {rows.length}</span></span></div>
        <div className="card kpi"><span className="kpi-label">Stale counts</span><span className="kpi-val num" style={{ color: stale.length ? "var(--amber)" : undefined }}>{stale.length}</span>
          <span className="muted" style={{ fontSize: 12 }}>older than {staleAfter} days</span></div>
        <div className="card kpi"><span className="kpi-label">Large changes</span><span className="kpi-val num" style={{ color: flagged.length ? "var(--amber)" : undefined }}>{flagged.length}</span>
          <span className="muted" style={{ fontSize: 12 }}>planner should confirm</span></div>
      </div>

      {canCount && (
        <Card title="Enter a count" sub={`${role} · ${[...mine].sort().join(", ")}`}
          right={<button className="btn btn-primary" type="button" disabled={busy || !filled.length} onClick={save}>
            {busy ? "Saving…" : `Save ${filled.length || ""} count${filled.length === 1 ? "" : "s"}`}</button>}>
          {errors.length > 0 && (
            <div className="banner banner-red" role="alert" style={{ margin: "0 16px 12px", flexDirection: "column", alignItems: "flex-start" }}>
              <strong>{errors[0]}</strong>
              {errors.length > 1 && <ul style={{ margin: 0, paddingLeft: 18 }}>{errors.slice(1).map((e, i) => <li key={i}>{e}</li>)}</ul>}
            </div>
          )}
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Site · product</th><th scope="col" className="r">Current usable</th><th scope="col" className="r">Safety stock</th>
              <th scope="col">Counted</th><th scope="col">Blocked</th><th scope="col">Note</th></tr></thead>
            <tbody>
              {editable.map((r) => {
                const d = draft[key(r)] ?? { counted: "", blocked: "", note: "" };
                const id = key(r).replace("|", "-");
                return (
                  <tr key={key(r)}>
                    <th scope="row"><span style={{ fontWeight: 600 }}>{r.node_name}</span> <span className="code">{r.sku}</span>
                      <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>Storage limit {int(r.max_storage)}</div></th>
                    <td className="r num">{int(r.on_hand)}<div className="muted" style={{ fontSize: 12 }}>{r.count ? `count, ${ageText(r.count.age_days ?? 0)}` : "generated data"}</div></td>
                    <td className="r num">{int(r.safety_stock)}</td>
                    <td><label className="sr-only" htmlFor={`c-${id}`}>Counted {r.node_name} {r.sku}</label>
                      <input id={`c-${id}`} className="input num" type="number" min={0} step={1} inputMode="numeric" style={{ width: 110 }}
                        value={d.counted} placeholder={String(Math.round(r.on_hand))} onChange={(e) => set(r, "counted", e.target.value)} /></td>
                    <td><label className="sr-only" htmlFor={`b-${id}`}>Blocked {r.node_name} {r.sku}</label>
                      <input id={`b-${id}`} className="input num" type="number" min={0} step={1} inputMode="numeric" style={{ width: 90 }}
                        value={d.blocked} placeholder="0" onChange={(e) => set(r, "blocked", e.target.value)} /></td>
                    <td><label className="sr-only" htmlFor={`n-${id}`}>Note {r.node_name} {r.sku}</label>
                      <input id={`n-${id}`} className="input" maxLength={200} style={{ width: 200 }}
                        value={d.note} placeholder="Optional" onChange={(e) => set(r, "note", e.target.value)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          <div className="spread" style={{ padding: "12px 16px", flexWrap: "wrap", gap: 10, borderTop: "1px solid var(--border)" }}>
            <span className="muted" style={{ fontSize: 13 }}>Bulk count? Upload a CSV with columns <span className="code">{TEMPLATE_HEADER}</span>. One bad row rejects the whole file, so nothing is half-saved.</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn" type="button" onClick={template}><Icon name="download" size={15} />Template</button>
              <label className="btn" style={{ cursor: busy ? "not-allowed" : "pointer" }}>
                <Icon name="arrow" size={15} />Upload CSV
                <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" disabled={busy}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
              </label>
            </div>
          </div>
        </Card>
      )}

      <Card title="Current stock, all sites" sub={isPlanner ? "Runs started with “Plan from latest stock counts” use these figures, frozen when the run starts." : undefined}>
        {pos.loading && !pos.data ? <div className="skel" style={{ height: 200, margin: 16 }} /> : (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">Site · product</th><th scope="col" className="r">Usable on hand</th><th scope="col" className="r">Generated data</th><th scope="col">Source</th><th scope="col">Checks</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const c = r.count;
                const isStale = c && (c.age_days ?? 0) > staleAfter;
                return (
                  <tr key={key(r)}>
                    <th scope="row"><span style={{ fontWeight: 600 }}>{r.node_name}</span> <span className="code">{r.sku}</span></th>
                    <td className="r num" style={{ fontWeight: 600 }}>{int(r.on_hand)}{c && c.blocked > 0 && <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{int(c.blocked)} blocked</div>}</td>
                    <td className="r num muted">{int(r.dataset_on_hand)}</td>
                    <td>{c ? <>Count by {c.counted_by}<div className="muted" style={{ fontSize: 12 }}>{dateTimeOf(c.counted_at)} · {c.source === "csv" ? "CSV upload" : "form"}{c.note ? ` · “${c.note}”` : ""}</div></>
                      : <span className="muted">Generated data</span>}</td>
                    <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {isStale && <span className="chip chip-warn">Stale · {ageText(c!.age_days ?? 0)}</span>}
                      {c?.flags.includes("LARGE_CHANGE") && <span className="chip chip-warn" title={`Previous figure ${int(c.previous)}`}>Large change from {int(c.previous)}</span>}
                      {c && !isStale && !c.flags.length && <span className="chip chip-ok">OK</span>}
                      {r.on_hand < r.safety_stock && <span className="chip chip-bad">Below safety stock ({int(r.safety_stock)})</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </Card>

      <Card title="Recent counts" sub="Append-only: a new count never overwrites an old one.">
        {hist.data?.length ? (
          <div className="tbl-wrap"><table className="t">
            <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Site · product</th><th scope="col" className="r">Previous</th><th scope="col" className="r">Counted</th><th scope="col" className="r">Blocked</th><th scope="col" className="r">Usable</th><th scope="col">Batch</th></tr></thead>
            <tbody>{hist.data.map((h) => (
              <tr key={h.count_id}>
                <td className="num">{dateTimeOf(h.counted_at)}</td>
                <td>{h.counted_by}<div className="muted" style={{ fontSize: 12 }}>{h.role}</div></td>
                <th scope="row">{h.node_id} <span className="code">{h.sku}</span></th>
                <td className="r num muted">{int(h.previous)}</td>
                <td className="r num">{int(h.counted)}</td>
                <td className="r num">{int(h.blocked)}</td>
                <td className="r num" style={{ fontWeight: 600 }}>{int(h.on_hand)}</td>
                <td><span className="code">{h.batch_id}</span>{h.source === "csv" && <span className="muted" style={{ fontSize: 12 }}> · CSV</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title="No counts yet">{canCount ? "Enter a count above or upload a CSV." : "Warehouse and plant staff enter counts on this page."}</Empty>}
      </Card>
    </>
  );
}
