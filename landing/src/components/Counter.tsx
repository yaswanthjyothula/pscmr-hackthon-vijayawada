import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { prefersReducedMotion } from "../hooks/useReducedMotion";

gsap.registerPlugin(ScrollTrigger);

type Props = { to: number; decimals?: number; prefix?: string; suffix?: string; start?: "load" | "view"; delay?: number; className?: string };

/** Counts up over 1.2s with tabular figures; starts on load or when 60% in view. */
export function Counter({ to, decimals = 0, prefix = "", suffix = "", start = "view", delay = 0, className = "" }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fmt = (v: number) => `${prefix}${v.toFixed(decimals)}${suffix}`;
    if (prefersReducedMotion()) { el.textContent = fmt(to); return; }
    const obj = { v: 0 };
    el.textContent = fmt(0);
    const tween = gsap.to(obj, {
      v: to, duration: 1.2, delay, ease: "power2.out", paused: start === "view",
      onUpdate: () => { el.textContent = fmt(obj.v); },
    });
    const st = start === "view" ? ScrollTrigger.create({ trigger: el, start: "top 60%", once: true, onEnter: () => tween.play() }) : null;
    return () => { tween.kill(); st?.kill(); };
  }, [to, decimals, prefix, suffix, start, delay]);
  return <span ref={ref} className={`tabular ${className}`}>{`${prefix}${to.toFixed(decimals)}${suffix}`}</span>;
}
