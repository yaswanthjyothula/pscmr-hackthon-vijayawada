import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import type { RunStatus } from "../lib/types";

export function Conf({ value, wide = false }: { value: number; wide?: boolean }) {
  const p = Math.round(value * 100);
  return (
    <span className="conf" style={wide ? { width: "100%" } : undefined}>
      <span className="conf-track" style={wide ? { width: "100%", flex: 1, height: 6 } : undefined}>
        <span className="conf-fill" style={{ width: `${p}%` }} />
      </span>
      <strong className="num" style={{ color: "var(--text)" }}>{p}%</strong>
    </span>
  );
}

export function AiBadge({ style }: { style?: React.CSSProperties }) {
  return <span className="ai-badge" style={style} title="Produced by an AI agent; numbers come from tools and the optimizer">AI</span>;
}

const STATUS: Record<RunStatus, [string, string]> = {
  RUNNING: ["Running", "pill info"], AWAITING_APPROVAL: ["Awaiting approval", "pill await"],
  AWAITING_HEAD: ["Awaiting head", "pill await"], APPROVED: ["Approved", "pill approved"],
  REJECTED: ["Rejected", "pill rejected"], BLOCKED: ["Blocked", "pill rejected"], FAILED: ["Failed", "pill rejected"],
};
export function StatusPill({ status }: { status: RunStatus }) {
  const [label, cls] = STATUS[status] ?? [status, "pill draft"];
  return <span className={cls}>{label}</span>;
}

export function Kpi({ label, value, unit, tag, tagCls = "pill draft", delta, deltaCls, children }: {
  label: string; value: ReactNode; unit?: string; tag?: string; tagCls?: string; delta?: ReactNode; deltaCls?: string;
  children?: ReactNode;
}) {
  return (
    <div className="card kpi">
      <div className="spread">
        <span className="kpi-label">{label}</span>
        {tag && <span className={tagCls} style={{ fontSize: 10, height: 18 }}>{tag}</span>}
      </div>
      <span className="kpi-val num">{value}{unit && <span className="kpi-unit">{unit}</span>}</span>
      {children}
      {delta && <span className={deltaCls}>{delta}</span>}
    </div>
  );
}

export function Card({ title, sub, right, children, ai, style, label }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; ai?: boolean;
  style?: React.CSSProperties; label?: string;
}) {
  return (
    <section className={ai ? "card-ai" : "card"} aria-label={label ?? (typeof title === "string" ? title : undefined)} style={style}>
      {title && (
        <div className="card-hd">
          <div style={{ minWidth: 0 }}>
            <h3>{title}</h3>
            {sub && <p className="muted" style={{ fontSize: 12 }}>{sub}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

/** Dialog with focus trap-lite: focuses the first control, closes on Escape, restores focus on close. */
export function Modal({ title, sub, onClose, children, footer, labelId = "dlg-t" }: {
  title: string; sub?: ReactNode; onClose: () => void; children?: ReactNode; footer: ReactNode; labelId?: string;
}) {
  const ref = useDialog(onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={labelId} ref={ref}>
        <div style={{ padding: "20px 20px 0", display: "flex", flexDirection: "column", gap: 6 }}>
          <h2 id={labelId} style={{ fontSize: 18 }}>{title}</h2>
          {sub && <p className="t2" style={{ fontSize: 13 }}>{sub}</p>}
        </div>
        {children}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "16px 20px", marginTop: 16, borderTop: "1px solid var(--border)" }}>{footer}</div>
      </div>
    </>
  );
}

export function Drawer({ title, sub, onClose, children, footer, labelId = "drw-t" }: {
  title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; footer: ReactNode; labelId?: string;
}) {
  const ref = useDialog(onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby={labelId} ref={ref}>
        <div style={{ padding: 20, borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <h2 id={labelId} style={{ fontSize: 18 }}>{title}</h2>
            {sub && <p className="t2" style={{ fontSize: 13 }}>{sub}</p>}
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={16} stroke={2} /></button>
        </div>
        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 22, overflowY: "auto", flex: 1 }}>{children}</div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "16px 20px", borderTop: "1px solid var(--border)" }}>{footer}</div>
      </aside>
    </>
  );
}

function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement & HTMLElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>("input, textarea, select, button:not([aria-label=Close])");
    (first ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && el) {
        const f = Array.from(el.querySelectorAll<HTMLElement>("button, input, textarea, select, a[href]")).filter((x) => !x.hasAttribute("disabled"));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [onClose]);
  return ref;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name="info" size={28} color="var(--text-3)" />
      <h3>{title}</h3>
      {children && <p style={{ maxWidth: 520 }}>{children}</p>}
      {action}
    </div>
  );
}

/** Shown on run-dependent pages before any run exists. */
export function NeedsRun({ what }: { what: string }) {
  return (
    <div className="card">
      <Empty title={`No ${what} yet`} action={<Link className="btn btn-primary" to="/app/disruption">Go to the disruption and run the agents</Link>}>
        {what[0].toUpperCase() + what.slice(1)} appear after the agents and the optimizer have run for a scenario.
        Runs are saved, so they are still here after a restart or on another device.
      </Empty>
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="stack" aria-busy="true" aria-label={label}>
      <div className="skel" style={{ height: 28, width: 280 }} />
      <div className="grid-kpi">{[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 96 }} />)}</div>
      <div className="skel" style={{ height: 260 }} />
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <div className="banner banner-red" role="alert"><Icon name="warn" color="var(--red)" /><div>{children}</div></div>;
}

export function DqChip({ flag }: { flag: string }) {
  return <span className="chip chip-warn"><Icon name="warn" size={14} stroke={2} />{flag}</span>;
}
