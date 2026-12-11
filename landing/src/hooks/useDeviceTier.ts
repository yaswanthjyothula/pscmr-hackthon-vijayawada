import { useEffect, useState } from "react";

export type Tier = "high" | "medium" | "low" | "none";

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function detectTier(): Tier {
  if (typeof window === "undefined") return "medium";
  if (!hasWebGL()) return "none";
  const w = window.innerWidth;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (w < 768) return "low";
  if (w < 1280 || cores <= 4) return "medium";
  return "high";
}

/** Device tier from screen width, CPU cores and WebGL support. Re-evaluated on resize across breakpoints. */
export function useDeviceTier(): Tier {
  const [tier, setTier] = useState<Tier>(detectTier);
  useEffect(() => {
    const on = () => setTier(detectTier());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return tier;
}

export const DPR: Record<Tier, [number, number]> = { high: [1, 1.75], medium: [1, 1.5], low: [1, 1], none: [1, 1] };
