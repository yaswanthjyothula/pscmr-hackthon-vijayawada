import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { AGENTS } from "../styles/tokens";
import { GlassPanel } from "../components/GlassPanel";
import { MagneticButton } from "../components/MagneticButton";
import { Counter } from "../components/Counter";
import { SplitText } from "../components/SplitText";
import { story } from "../story";

/** Scene 1: the calm. Not pinned; the 3D layer shows the hanging containers in front of the wordmark. */
export function Hero({ ready, reduced }: { ready: boolean; reduced: boolean }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || !ready) return;
    if (reduced) { story.intro = 1; gsap.set(root.querySelectorAll(".hero-in, .reveal-line"), { opacity: 1, yPercent: 0, filter: "none" }); return; }
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.to(story, { intro: 1, duration: 1.6, ease: "none" }, 0)
        .fromTo(".reveal-line", { yPercent: 110 }, { yPercent: 0, duration: 0.9, stagger: 0.08, ease: "power4.out" }, 0.35)
        .fromTo(".hero-in", { opacity: 0, filter: "blur(14px)", y: 16 }, { opacity: 1, filter: "blur(0px)", y: 0, duration: 0.9, stagger: 0.1, ease: "power4.out" }, 0.5);
    }, root);
    return () => ctx.revert();
  }, [ready, reduced]);

  return (
    <section ref={ref} id="top" aria-label="Introduction" className="relative z-10 flex min-h-[100svh] flex-col justify-between px-3 pb-4 pt-[46svh] md:px-6 md:pb-6 md:pt-32">
      <div className="mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-12 items-center gap-6">
        <GlassPanel tone="light" className="hero-in col-span-12 p-6 opacity-0 md:col-span-7 md:p-9 lg:col-span-5">
          <p className="eyebrow flex items-center gap-2 text-ink"><span className="h-2 w-2 rounded-full bg-orange" aria-hidden="true" />Agentic AI · Supply chain resilience</p>
          <SplitText as="h1" className="display mt-5 text-[clamp(2.5rem,4.6vw,4.75rem)] font-semibold text-ink"
            lines={["Recover from", "supplier shocks", "in minutes,", "not days."]} />
          <p className="mt-5 max-w-[46ch] text-[16px] leading-relaxed text-ink/80">
            Four AI agents detect the disruption and propose a plan. An optimizer validates it. Your planner decides.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <MagneticButton href="#problem" variant="ink">See how it works <span aria-hidden="true">↓</span></MagneticButton>
            <MagneticButton href="#how" variant="glass">Watch the demo</MagneticButton>
          </div>
        </GlassPanel>
        <div className="hero-in col-span-12 opacity-0 md:col-span-4 md:col-start-9 md:self-end md:pb-24 lg:col-span-3 lg:col-start-10">
          <GlassPanel tone="light" className="p-5">
            <p className="text-[15px] font-medium leading-snug text-ink">Built for planners who can't afford a 3-day scramble.</p>
            <ul className="mt-4 flex gap-2" aria-label="The four agents">
              {AGENTS.map((a) => (
                <li key={a.key} title={a.name} className="flex h-10 w-10 items-center justify-center rounded-full text-[14px] font-bold ring-1 ring-ink/10"
                  style={{ background: a.color, color: a.ink }}>
                  <span aria-hidden="true">{a.short}</span><span className="sr-only">{a.name}</span>
                </li>
              ))}
            </ul>
          </GlassPanel>
        </div>
      </div>

      <GlassPanel tone="light" className="hero-in mx-auto mt-6 flex !bg-white/75 w-full max-w-[1320px] snap-x items-stretch gap-0 overflow-x-auto opacity-0">
        {[
          { v: <Counter to={3.7} decimals={1} suffix=" yrs" start="load" delay={1.4} />, l: "average gap between month-long supply disruptions (McKinsey, 2020)" },
          { v: <><span aria-hidden="true">~</span><Counter to={30} suffix=" min" start="load" delay={1.5} /></>, l: "to an approved plan (expected)" },
          { v: <>4 + 1</>, l: "specialist agents + coordinator" },
        ].map((s, i) => (
          <div key={i} className={`min-w-[240px] flex-1 snap-start px-6 py-5 md:px-8 ${i ? "border-l border-white/60" : ""}`}>
            <div className="display text-[clamp(2rem,3.4vw,3.25rem)] font-semibold text-ink tabular">{s.v}</div>
            <div className="mt-1 text-[13px] text-ink/75">{s.l}</div>
          </div>
        ))}
        <div className="flex items-center px-6">
          <a href="#problem" aria-label="Scroll to the story" className="scroll-pulse flex h-14 w-14 items-center justify-center rounded-full border border-ink/70 text-ink transition-colors hover:border-orange hover:text-orange-dark">
            <span aria-hidden="true" className="text-xl">↓</span>
          </a>
        </div>
      </GlassPanel>
    </section>
  );
}
