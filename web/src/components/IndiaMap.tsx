import type { NetNode } from "../lib/types";

// Schematic India outline and node positions from the design (NetworkMap.dc.html, 700x680 canvas).
const OUTLINE = "M31 307 L64 366 L121 360 L126 406 L141 472 L163 538 L196 604 L229 646 L244 626 L280 597 L288 538 L286 483 L335 459 L390 402 L434 366 L449 349 L473 344 L482 336 L480 252 L500 252 L548 239 L585 274 L605 267 L618 239 L662 208 L636 177 L596 182 L548 212 L502 232 L480 221 L462 210 L416 210 L372 221 L306 195 L288 160 L258 138 L262 111 L236 43 L185 23 L152 63 L163 107 L165 142 L139 168 L106 210 L73 223 L55 245 L77 265 L38 292 Z";
const POS: Record<string, [number, number]> = {
  S1: [160, 425], S2: [217, 582], S3: [121, 318], P1: [150, 376], P2: [236, 544], DC1: [110, 400], DC2: [223, 195], DC3: [468, 327],
};
// Fallback for nodes the design did not place: linear lon/lat projection fitted to the placed nodes.
const project = (n: NetNode): [number, number] => POS[n.id] ?? [160 + 22 * (n.lon - 73.86), 425 - 22 * (n.lat - 18.52)];

export interface MapLane { from: string; to: string; kind: "normal" | "disrupted" | "proposed"; label?: string }

export function IndiaMap({ nodes, lanes, disrupted, atRisk = [], selected, onSelect, height = 680, showLabels = true }: {
  nodes: NetNode[]; lanes: MapLane[]; disrupted: string[]; atRisk?: string[]; selected?: string | null;
  onSelect?: (id: string) => void; height?: number; showLabels?: boolean;
}) {
  const W = 700, H = 680;
  const pos = Object.fromEntries(nodes.map((n) => [n.id, project(n)]));
  const curve = (a: [number, number], b: [number, number], bend: number) => {
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    return `M${a[0]} ${a[1]} Q${mx - dy * bend} ${my + dx * bend} ${b[0]} ${b[1]}`;
  };
  const scale = height / H;
  return (
    <div style={{ position: "relative", width: W * scale, maxWidth: "100%", height, margin: "0 auto" }}>
      <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} role="img" style={{ position: "absolute", inset: 0 }}
        aria-label={`Map of the VoltEdge network: ${nodes.length} sites${disrupted.length ? `; ${disrupted.join(", ")} disrupted` : ""}`}>
        <path d={OUTLINE} fill="var(--surface-2)" stroke="var(--border-strong)" strokeWidth="1.2" />
        <g fill="none" strokeWidth="2">
          {lanes.filter((l) => l.kind !== "proposed").map((l, i) => pos[l.from] && pos[l.to] && (
            <path key={`n${i}`} d={curve(pos[l.from], pos[l.to], 0)} stroke={l.kind === "disrupted" ? "var(--red)" : "var(--chart-4)"}
              strokeDasharray={l.kind === "disrupted" ? "6 5" : undefined} opacity={l.kind === "disrupted" ? 1 : 0.7} />
          ))}
        </g>
        <g fill="none" stroke="var(--teal-bar)" strokeWidth="2.5" strokeDasharray="7 5">
          {lanes.filter((l) => l.kind === "proposed").map((l, i) => pos[l.from] && pos[l.to] && (
            <path key={`p${i}`} d={curve(pos[l.from], pos[l.to], 0.18)} />
          ))}
        </g>
        {showLabels && (
          <g fontFamily="Inter, sans-serif" fontSize="11" fontWeight="600" fill="var(--teal)">
            {lanes.filter((l) => l.kind === "proposed" && l.label).map((l, i) => {
              const a = pos[l.from], b = pos[l.to];
              if (!a || !b) return null;
              const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * 0.09, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * 0.09;
              return <text key={i} x={mx + 6} y={my} paintOrder="stroke" stroke="var(--surface)" strokeWidth={3}>{l.label}</text>;
            })}
          </g>
        )}
      </svg>
      {nodes.map((n) => {
        const [x, y] = pos[n.id];
        const bad = disrupted.includes(n.id);
        const risk = atRisk.includes(n.id);
        const kind = n.type === "SUPPLIER" ? "s" : n.type === "PLANT" ? "p" : "w";
        const color = bad ? "var(--red)" : kind === "s" ? "var(--teal-bar)" : kind === "p" ? "var(--chart-3)" : "var(--chart-1)";
        const sel = n.id === selected;
        const size = (kind === "w" ? 13 : 16) * Math.max(0.8, scale);
        const Tag = onSelect ? "button" : "span";
        return (
          <Tag key={n.id} type={onSelect ? "button" : undefined} onClick={onSelect ? () => onSelect(n.id) : undefined}
            aria-pressed={onSelect ? sel : undefined}
            aria-label={`${n.name}${bad ? ", disrupted" : risk ? ", at risk" : ""}`}
            style={{ position: "absolute", left: x * scale, top: y * scale, transform: "translate(-50%, -50%)", display: "flex", alignItems: "center",
              gap: 6, padding: 0, border: 0, background: "none", cursor: onSelect ? "pointer" : "default", font: "inherit", minHeight: onSelect ? 44 : undefined }}>
            <span style={{ width: size, height: size, borderRadius: kind === "s" ? "50%" : 3, background: color, flex: "none",
              transform: kind === "w" ? "rotate(45deg)" : undefined,
              boxShadow: `0 0 0 ${sel ? 3 : 2}px var(--surface), 0 0 0 ${sel ? 6 : 2}px ${risk && !bad ? "var(--amber)" : color}` }} />
            {showLabels && (
              <span style={{ fontSize: scale < 0.7 ? 10 : 12, fontWeight: 600, background: "var(--surface)", border: "1px solid var(--border)",
                borderRadius: 6, padding: "2px 6px", whiteSpace: "nowrap", color: "var(--text)" }}>{n.name}</span>
            )}
          </Tag>
        );
      })}
    </div>
  );
}

export function MapLegend() {
  const it = (el: React.ReactNode, label: string) => <span style={{ display: "flex", alignItems: "center", gap: 6 }}>{el}{label}</span>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: "12px 16px", borderBottom: "1px solid var(--border)", fontSize: 12, color: "var(--text-2)" }}>
      {it(<span style={{ width: 12, height: 12, borderRadius: "50%", background: "var(--teal-bar)" }} />, "Supplier")}
      {it(<span style={{ width: 12, height: 12, borderRadius: 3, background: "var(--chart-3)" }} />, "Plant")}
      {it(<span style={{ width: 11, height: 11, transform: "rotate(45deg)", background: "var(--chart-1)" }} />, "Warehouse")}
      {it(<span style={{ width: 12, height: 12, borderRadius: "50%", background: "var(--red)" }} />, "Disrupted")}
      {it(<svg width="22" height="6" aria-hidden="true"><path d="M0 3h22" stroke="var(--red)" strokeWidth="2" strokeDasharray="4 3" /></svg>, "Lane cut")}
      {it(<svg width="22" height="6" aria-hidden="true"><path d="M0 3h22" stroke="var(--teal-bar)" strokeWidth="2" strokeDasharray="4 3" /></svg>, "Response lane in plan")}
      <span className="muted" style={{ marginLeft: "auto" }}>Positions schematic</span>
    </div>
  );
}
