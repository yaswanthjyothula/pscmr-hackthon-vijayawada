import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { prefersReducedMotion } from "../hooks/useReducedMotion";

/** Thin orange progress line and assembling letters; at most 1.5s, skipped when already seen this session. */
export function Preloader({ onDone }: { onDone: () => void }) {
  const [gone, setGone] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seen = sessionStorage.getItem("oc-loaded") === "1";
    if (seen || prefersReducedMotion()) { setGone(true); onDone(); return; }
    const el = ref.current!;
    const tl = gsap.timeline({ onComplete: () => { sessionStorage.setItem("oc-loaded", "1"); setGone(true); onDone(); } });
    tl.fromTo(el.querySelectorAll(".pl-l"), { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, stagger: 0.05, duration: 0.5, ease: "power4.out" })
      .fromTo(el.querySelector(".pl-bar"), { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: "power2.inOut" }, 0)
      .to(el, { yPercent: -100, duration: 0.5, ease: "power4.inOut" }, 1.0);
    return () => { tl.kill(); };
  }, [onDone]);
  if (gone) return null;
  return (
    <div ref={ref} className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-6 bg-ink text-white" role="status" aria-label="Loading">
      <div className="display flex overflow-hidden text-[12vw] font-semibold md:text-[7vw]" aria-hidden="true">
        {"OPENCHAIN".split("").map((c, i) => <span key={i} className="pl-l inline-block">{c}</span>)}
      </div>
      <div className="h-[2px] w-[40vw] max-w-[420px] bg-white/10">
        <div className="pl-bar h-full origin-left bg-orange" />
      </div>
    </div>
  );
}
