/** Brand palette. The only place colour values live in the landing page (Tailwind config mirrors them). */
export const C = {
  INK: "#030A09",
  ORANGE: "#E95010",
  NAVY: "#232F5D",
  CREAM: "#FEEECA",
  GREY: "#C4C6CA",
  WHITE: "#FFFFFF",
  ORANGE_DARK: "#C7430D",
  NAVY_TINT: "#E6E8F0",
  SKY_TOP: "#F7F3EA",
  DEEP_INK: "#0B1110",
} as const;

export type AgentKey = "demand" | "supply" | "inventory" | "logistics";

export const AGENTS: { key: AgentKey; name: string; short: string; color: string; label: string; ink: string; role: string }[] = [
  { key: "demand", name: "Demand Intelligence", short: "D", color: C.ORANGE, label: "DEMAND", ink: C.WHITE,
    role: "Finds demand at risk and which customers come first." },
  { key: "supply", name: "Supplier Risk", short: "S", color: C.NAVY, label: "SUPPLY", ink: C.WHITE,
    role: "Calculates the shortage and finds alternate suppliers." },
  { key: "inventory", name: "Inventory", short: "I", color: C.INK, label: "INVENTORY", ink: C.WHITE,
    role: "Spots spare stock and plans transfers." },
  { key: "logistics", name: "Logistics", short: "L", color: C.CREAM, label: "LOGISTICS", ink: C.INK,
    role: "Plans express routes and transfers." },
];

export const APP_URL: string = import.meta.env.VITE_APP_URL ?? "/app/control-tower";
export const REPO_URL = "https://github.com/yaswanthjyothula/pscmr-hackthon-vijayawada";

/** Motion system */
export const EASE = { reveal: "power4.out", camera: "power2.inOut", land: "elastic.out(1, 0.6)" } as const;
export const DUR = { micro: 0.25, ui: 0.6, reveal: 0.9, camera: 1.4 } as const;
