import { useMemo, useRef, useState, type ReactNode } from "react";
import { dayLabel, int } from "../lib/format";

// Charts are plain SVG. Series colors follow the entity (method), never its rank:
// OpenChAIn teal (chart-2), optimization-only amber (chart-3), reorder rule grey (chart-4, dashed),
// no action charcoal (chart-1, dotted). Dash patterns are the secondary encoding so identity is never color-alone.
export const METHOD_STYLE: Record<string, { color: string; dash?: string; label: string }> = {
  openchain_A: { color: "var(--chart-2)", label: "OpenChAIn A", dash: "2 3" },
  openchain_B: { color: "var(--chart-2)", label: "OpenChAIn B", dash: "8 3" },
  openchain_C: { color: "var(--chart-2)", label: "OpenChAIn C" },
  opt_only: { color: "var(--chart-3)", label: "Optimization only" },
  reorder: { color: "var(--chart-4)", label: "Reorder rule", dash: "6 4" },
  no_action: { color: "var(--chart-1)", label: "No action", dash: "2 4" },
};

export interface LineSeries { key: string; label: string; color: string; dash?: string; values: number[] }

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** Multi-series line chart over simulation days with crosshair tooltip and optional shaded window. */
export function LineChart({ series, height = 260, unit = "", band, ariaLabel, yFmt = int, marker }: {
  series: LineSeries[]; height?: number; unit?: string; band?: [number, number] | null; ariaLabel: string;
  yFmt?: (v: number) => string; marker?: { day: number; label: string } | null;
}) {
  const W = 720, H = height, L = 56, R = 16, T = 14, B = 30;
  const n = Math.max(0, ...series.map((s) => s.values.length));
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i: number) => L + (n <= 1 ? 0 : (i * (W - L - R)) / (n - 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const xticks = Array.from({ length: n }, (_, i) => i).filter((i) => i % 7 === 0);

  const onMove = (e: React.MouseEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || n < 2) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * (n - 1));
    setHover(i >= 0 && i < n ? i : null);
  };
  return (
    <div style={{ position: "relative" }}>
      <svg ref={ref} className="chart" width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}
        onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ display: "block" }}>
        {band && <rect x={x(band[0])} y={T} width={Math.max(2, x(band[1]) - x(band[0]))} height={H - T - B} fill="var(--red-bg)" opacity={0.7} />}
        <g stroke="var(--border)">{ticks.map((t) => <line key={t} x1={L} x2={W - R} y1={y(t)} y2={y(t)} />)}</g>
        <g fontSize="11" fill="var(--text-3)">
          {ticks.map((t) => <text key={t} x={L - 8} y={y(t) + 4} textAnchor="end">{yFmt(t)}{unit}</text>)}
          {xticks.map((i) => <text key={i} x={x(i)} y={H - 10} textAnchor="middle">Day {i}</text>)}
        </g>
        {marker && (
          <g>
            <line x1={x(marker.day)} x2={x(marker.day)} y1={T} y2={H - B} stroke="var(--red)" strokeDasharray="3 3" />
            <text x={x(marker.day) + 4} y={T + 10} fontSize="10" fill="var(--red)">{marker.label}</text>
          </g>
        )}
        {series.map((s) => (
          <polyline key={s.key} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dash}
            strokeLinejoin="round" strokeLinecap="round" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        ))}
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--border-strong)" />
            {series.map((s) => (
              <circle key={s.key} cx={x(hover)} cy={y(s.values[hover] ?? 0)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {hover != null && (
        <div className="chart-tip" style={{ left: `calc(${(x(hover) / W) * 100}% + ${hover > n / 2 ? -170 : 12}px)`, top: 8 }}>
          <strong style={{ display: "block", marginBottom: 4 }}>Day {hover} · {dayLabel(hover)}</strong>
          {series.map((s) => (
            <div key={s.key} className="spread" style={{ gap: 12 }}>
              <span><i style={{ display: "inline-block", width: 10, height: 2, background: s.color, marginRight: 6, verticalAlign: "middle" }} />{s.label}</span>
              <strong className="num">{yFmt(s.values[hover] ?? 0)}{unit}</strong>
            </div>
          ))}
        </div>
      )}
      {series.length > 1 && <Legend items={series} />}
    </div>
  );
}

export function Legend({ items }: { items: { key: string; label: string; color: string; dash?: string }[] }) {
  return (
    <div className="chart-legend" style={{ padding: "8px 0 0 56px" }}>
      {items.map((s) => (
        <span key={s.key} style={{ display: "inline-flex", alignItems: "center" }}>
          <svg width="18" height="6" aria-hidden="true" style={{ marginRight: 6 }}>
            <line x1="1" x2="17" y1="3" y2="3" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash} strokeLinecap="round" />
          </svg>
          {s.label}
        </span>
      ))}
    </div>
  );
}

export interface ScatterPoint { key: string; label: string; x: number; y: number; color: string; shape?: "circle" | "diamond"; emphasis?: boolean; sub?: string }

/** Added cost (x, rupees) vs fill rate (y, 0-1). One axis each; direct labels on every point (<= 6 points). */
export function Scatter({ points, target, ariaLabel, xFmt, height = 320 }: {
  points: ScatterPoint[]; target?: { y: number; label: string } | null; ariaLabel: string; xFmt: (v: number) => string; height?: number;
}) {
  const W = 540, H = height, L = 52, R = 24, T = 20, B = 46;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y).concat(target ? [target.y] : []);
  const xmax = niceMax(Math.max(1, ...xs) * 1.08);
  const ylo = Math.max(0, Math.floor((Math.min(...ys) - 0.04) * 20) / 20);
  const yhi = Math.min(1, Math.ceil((Math.max(...ys) + 0.02) * 20) / 20);
  const x = (v: number) => L + ((W - L - R) * v) / xmax;
  const y = (v: number) => T + (H - T - B) * (1 - (v - ylo) / Math.max(0.01, yhi - ylo));
  const yt = useMemo(() => {
    const out: number[] = [];
    const step = yhi - ylo > 0.3 ? 0.1 : 0.05;
    for (let v = ylo; v <= yhi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
    return out;
  }, [ylo, yhi]);
  const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => f * xmax);
  const [hover, setHover] = useState<string | null>(null);
  const hp = points.find((p) => p.key === hover);
  return (
    <div style={{ position: "relative" }}>
      <svg className="chart" width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} style={{ display: "block" }}>
        <g stroke="var(--border)">{yt.map((t) => <line key={t} x1={L} x2={W - R} y1={y(t)} y2={y(t)} />)}</g>
        <g fontSize="11" fill="var(--text-3)">
          {yt.map((t) => <text key={t} x={L - 8} y={y(t) + 4} textAnchor="end">{Math.round(t * 100)}%</text>)}
          {xt.map((t, i) => <text key={i} x={x(t)} y={H - B + 18} textAnchor="middle">{xFmt(t)}</text>)}
          <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle">Added cost vs no action</text>
        </g>
        {target && (
          <g>
            <line x1={L} x2={W - R} y1={y(target.y)} y2={y(target.y)} stroke="var(--green)" strokeDasharray="3 4" />
            <text x={W - R - 4} y={y(target.y) - 6} textAnchor="end" fontSize="10" fill="var(--green)">{target.label}</text>
          </g>
        )}
        {points.map((p) => {
          const r = p.emphasis ? 10 : 7;
          const cx = x(p.x), cy = y(p.y);
          const right = cx > W - 150;
          return (
            <g key={p.key} onMouseEnter={() => setHover(p.key)} onMouseLeave={() => setHover(null)} style={{ cursor: "default" }}>
              <circle cx={cx} cy={cy} r={18} fill="transparent" />
              {p.shape === "diamond"
                ? <rect x={cx - 7} y={cy - 7} width={14} height={14} fill={p.color} stroke="var(--surface)" strokeWidth={2} transform={`rotate(45 ${cx} ${cy})`} />
                : <circle cx={cx} cy={cy} r={r} fill={p.color} stroke="var(--surface)" strokeWidth={p.emphasis ? 3 : 2} />}
              <text x={right ? cx - r - 6 : cx + r + 6} y={cy + 4} textAnchor={right ? "end" : "start"} fontSize="12" fontWeight={600}
                fill={p.emphasis ? "var(--text)" : "var(--text-2)"}>{p.label}</text>
            </g>
          );
        })}
      </svg>
      {hp && (
        <div className="chart-tip" style={{ left: `calc(${(x(hp.x) / W) * 100}% + ${x(hp.x) > W / 2 ? -180 : 16}px)`, top: `${(y(hp.y) / H) * 100}%` }}>
          <strong style={{ display: "block" }}>{hp.label}</strong>
          <div className="spread"><span className="muted">Added cost</span><strong className="num">{xFmt(hp.x)}</strong></div>
          <div className="spread"><span className="muted">Fill rate</span><strong className="num">{(hp.y * 100).toFixed(1)}%</strong></div>
          {hp.sub && <div className="muted" style={{ marginTop: 2 }}>{hp.sub}</div>}
        </div>
      )}
    </div>
  );
}

/** Horizontal stacked bars: one row per method, segments = cost categories (2px surface gaps between fills). */
export function StackedBars({ rows, keys, ariaLabel, fmt }: {
  rows: { key: string; label: string; values: Record<string, number> }[];
  keys: { key: string; label: string; color: string }[]; ariaLabel: string; fmt: (v: number) => string;
}) {
  const max = Math.max(1, ...rows.map((r) => keys.reduce((s, k) => s + Math.max(0, r.values[k.key] ?? 0), 0)));
  const [tip, setTip] = useState<{ row: string; k: string; v: number; x: number; y: number } | null>(null);
  return (
    <div style={{ position: "relative" }} role="img" aria-label={ariaLabel}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {rows.map((r) => {
          const tot = keys.reduce((s, k) => s + Math.max(0, r.values[k.key] ?? 0), 0);
          return (
            <div key={r.key} style={{ display: "grid", gridTemplateColumns: "140px minmax(0,1fr) 110px", gap: 10, alignItems: "center" }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{r.label}</span>
              <div style={{ display: "flex", gap: 2, height: 18, width: `${(tot / max) * 100}%`, minWidth: 4 }}>
                {keys.map((k) => {
                  const v = Math.max(0, r.values[k.key] ?? 0);
                  if (v <= 0) return null;
                  return (
                    <span key={k.key} style={{ flex: v, background: k.color, borderRadius: 3, minWidth: 2 }}
                      onMouseEnter={(e) => setTip({ row: r.label, k: k.label, v, x: (e.currentTarget as HTMLElement).offsetLeft, y: (e.currentTarget as HTMLElement).offsetTop })}
                      onMouseLeave={() => setTip(null)} />
                  );
                })}
              </div>
              <span className="num" style={{ fontSize: 13, textAlign: "right", fontWeight: 600 }}>{fmt(tot)}</span>
            </div>
          );
        })}
      </div>
      {tip && <div className="chart-tip" style={{ left: 160, top: tip.y - 44 }}><strong>{tip.row}</strong><div className="spread"><span>{tip.k}</span><strong className="num">{fmt(tip.v)}</strong></div></div>}
      <div className="chart-legend" style={{ marginTop: 12 }}>
        {keys.map((k) => <span key={k.key}><i style={{ background: k.color, height: 10, width: 10, borderRadius: 2 }} />{k.label}</span>)}
      </div>
    </div>
  );
}

export function Spark({ values, color }: { values: number[]; color: string }) {
  if (!values.length) return null;
  const max = Math.max(1, ...values), min = Math.min(0, ...values);
  const pts = values.map((v, i) => `${(i * 120) / Math.max(1, values.length - 1)},${26 - ((v - min) / (max - min || 1)) * 24}`).join(" ");
  return (
    <svg width="100%" height="28" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function TableToggle({ chart, table }: { chart: ReactNode; table: ReactNode }) {
  const [t, setT] = useState(false);
  return (
    <div>
      <div className="seg" style={{ marginBottom: 10 }} role="group" aria-label="View">
        <button type="button" className={t ? "" : "on"} aria-pressed={!t} onClick={() => setT(false)}>Chart</button>
        <button type="button" className={t ? "on" : ""} aria-pressed={t} onClick={() => setT(true)}>Table</button>
      </div>
      {t ? table : chart}
    </div>
  );
}
