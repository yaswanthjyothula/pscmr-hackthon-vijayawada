// Display formatting only. Every number shown comes from the API; nothing is computed here
// beyond unit conversion (rupees to lakh, ratio to percent) and day-to-date labels.

const IN = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export const int = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? "–" : IN.format(Math.round(v)));

export const pct = (v: number | null | undefined, digits = 0) =>
  v == null ? "–" : `${(v * 100).toFixed(digits)}%`;

/** Rupees in lakh with one decimal: 209000 -> "₹2.1 lakh". */
export const lakh = (v: number | null | undefined, digits = 1, sign = false) => {
  if (v == null) return "–";
  const s = (v / 1e5).toFixed(digits);
  return `${sign && v > 0 ? "+" : ""}₹${s} lakh`;
};

/** Large costs in lakh with Indian grouping: 27921837 -> "₹279.2 lakh". */
export const lakhBig = (v: number | null | undefined) => {
  if (v == null) return "–";
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(v / 1e5)} lakh`;
};

export const rupees = (v: number | null | undefined) => (v == null ? "–" : `₹${IN.format(Math.round(v))}`);

// Day 0 of the planning horizon. Set from /api/meta (config.yaml calendar_start) when the app loads.
let CAL0 = new Date(Date.UTC(2026, 9, 11));
export function setCalendarStart(iso: string | undefined | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (m) CAL0 = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export const dayDate = (d: number) => new Date(CAL0.getTime() + d * 86400000);
export const dayLabel = (d: number | null | undefined) => {
  if (d == null) return "–";
  return dayDate(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};
export const dayShort = (d: number) =>
  dayDate(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const dow = (d: number) =>
  dayDate(d).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }).toUpperCase();
export const dom = (d: number) => dayDate(d).getUTCDate();

export const range = (a: number, b: number) => (a === b ? `Day ${a}` : `Days ${a}–${b}`);

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
export const dateTimeOf = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

export const NODE_NAMES: Record<string, string> = {
  S1: "S1 Pune", S2: "S2 Coimbatore", S3: "S3 Ahmedabad", P1: "P1 Nashik", P2: "P2 Hosur",
  DC1: "DC1 Mumbai", DC2: "DC2 Delhi", DC3: "DC3 Kolkata",
};
export const nodeName = (id: string | null | undefined) => (id ? NODE_NAMES[id] ?? id : "–");

export const AGENT_LABEL: Record<string, string> = {
  demand: "Demand Intelligence", supplier_risk: "Supplier Risk", inventory: "Inventory", logistics: "Logistics",
};

export const ACTION_LABEL: Record<string, string> = {
  PRIORITIZE_DEMAND: "Prioritise demand", DEFER_DEMAND: "Defer demand", ALT_SOURCE: "Alternate source",
  SPLIT_ORDER: "Split order", EXPEDITE_SUPPLIER: "Expedite supplier", REALLOCATE_STOCK: "Reallocate stock",
  RELEASE_SAFETY_STOCK: "Release safety stock", RESCHEDULE_PRODUCTION: "Reschedule production",
  EXPEDITE_SHIPMENT: "Expedite shipment", REROUTE: "Reroute", TRANSFER: "Transfer",
};

export const DQ_TITLE: Record<string, string> = {
  "DQ-01": "Missing column", "DQ-02": "Negative quantity", "DQ-03": "Unknown node", "DQ-04": "Missing demand rows",
  "DQ-05": "Demand outlier", "DQ-06": "Stale inventory", "DQ-07": "Zero lead time", "DQ-08": "Stock above storage",
  "DQ-09": "Large stock count change",
};
