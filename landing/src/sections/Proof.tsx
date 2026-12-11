import { useLayoutEffect, useMemo, useRef } from "react";
import { gsap } from "gsap";
import { GlassPanel } from "../components/GlassPanel";
import { SIM } from "../data";
import { C } from "../styles/tokens";

const W = 880, H = 340, PAD = { l: 56, r: 20, t: 20, b: 40 };
const SERIES = [
  { key: "Reorder rule", color: C.GREY, width: 2, dash: "6 6" },
  { key: "Optimization only", color: C.NAVY, width: 2, dash: undefined },
  { key: "OpenChAIn", color: C.ORANGE, width: 3.5, dash: undefined },
] as const;
const PILLARS = [
  ["Hybrid AI + optimizer", "Agents propose; a MILP solver sizes and validates."],
  ["Zero invented numbers", "Every figure comes from tools and the solver, then gets checked."],
  ["Explainable trade-offs", "Three options with cost, service and confidence side by side."],
  ["Human in control", "Only a planner approves. Every decision is logged."],
];

/** Scene 8: backlog over 42 days for the three methods, drawn on scroll. Data: simulator output. */
export function Proof({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const b = SIM.backlog;
  const max = Math.max(...SERIES.map((s) => Math.max(...(b[s.key] as number[]))));
  const yMax = Math.ceil(max / 2500) * 2500;
  const x = (d: number) => PAD.l + (d / (b.day.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  const paths = useMemo(() => SERIES.map((s) => (b[s.key] as number[]).map((v, i) => `${i ? "L" : "M"}${x(b.day[i]).toFixed(1)},${y(v).toFixed(1)}`).join("")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);
  const dis = SIM.disruption!;
  const ticks = Array.from({ length: yMax / 2500 + 1 }, (_, i) => i * 2500);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || reduced) return;
    const ctx = gsap.context(() => {
      root.querySelectorAll<SVGPathElement>(".p-line").forEach((p) => {
        const len = p.getTotalLength();
        gsap.fromTo(p, { strokeDasharray: `${len} ${len}`, strokeDashoffset: len },
          { strokeDashoffset: 0, ease: "none", scrollTrigger: { trigger: root.querySelector("svg"), start: "top 80%", end: "center 45%", scrub: 1 } });
      });
      gsap.fromTo(".p-pillar", { opacity: 0, y: 24 }, { opacity: 1, y: 0, stagger: 0.1, duration: 0.9, ease: "power4.out",
        scrollTrigger: { trigger: root.querySelector(".p-pillars"), start: "top 80%" } });
    }, root);
    return () => ctx.revert();
  }, [reduced]);

  return (
    <section ref={ref} aria-label="Proof" className="relative z-10 bg-sky-top px-3 py-28 md:px-6">
      <div className="mx-auto max-w-[1100px]">
        <p className="eyebrow text-ink">Proof</p>
        <h2 className="display mt-3 max-w-[20ch] text-[clamp(2rem,4vw,3.75rem)] font-semibold text-ink">Same shock. Three ways to respond.</h2>
        <GlassPanel tone="light" className="mt-10 p-5 md:p-8">
          <figure>
            <ul className="mb-4 flex flex-wrap gap-5 text-[13px] text-ink" aria-label="Legend">
              {SERIES.map((s) => (
                <li key={s.key} className="flex items-center gap-2">
                  <svg width="22" height="6" aria-hidden="true"><line x1="0" y1="3" x2="22" y2="3" stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash} /></svg>{s.key}
                </li>
              ))}
            </ul>
            <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
              aria-label={`Backlog in units over 42 days. Reorder rule peaks at ${Math.max(...b["Reorder rule"]).toLocaleString("en-IN")}, OpenChAIn at ${Math.max(...b.OpenChAIn).toLocaleString("en-IN")}, optimization only at ${Math.max(...b["Optimization only"]).toLocaleString("en-IN")}.`}>
              <rect x={x(dis.start_day - 0.5)} y={PAD.t} width={x(dis.end_day + 0.5) - x(dis.start_day - 0.5)} height={H - PAD.t - PAD.b} fill={C.CREAM} />
              <text x={x(dis.start_day - 0.5) + 6} y={PAD.t + 16} fontSize="12" fill={C.INK} fontWeight="600">Supplier shut</text>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={C.GREY} strokeOpacity="0.5" />
                  <text x={PAD.l - 8} y={y(t) + 4} fontSize="11" textAnchor="end" fill={C.INK} fillOpacity="0.7">{t >= 1000 ? `${t / 1000}k` : t}</text>
                </g>
              ))}
              {[0, 7, 14, 21, 28, 35, 41].map((d) => <text key={d} x={x(d)} y={H - PAD.b + 18} fontSize="11" textAnchor="middle" fill={C.INK} fillOpacity="0.7">{d}</text>)}
              <text x={(W + PAD.l) / 2} y={H - 4} fontSize="11" textAnchor="middle" fill={C.INK} fillOpacity="0.7">Day</text>
              {SERIES.map((s, i) => <path key={s.key} className={s.dash ? "" : "p-line"} d={paths[i]} fill="none" stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash} strokeLinejoin="round" strokeLinecap="round" />)}
            </svg>
            <figcaption className="mt-4 text-[13px] leading-relaxed text-ink/75">
              Backlog (units), simulator output for SC-1, seed 42. Optimization only plans with full advance knowledge of the shutdown;
              OpenChAIn reacts when it hits. We compare all three on identical scenarios and 8 KPIs.
            </figcaption>
          </figure>
        </GlassPanel>
        <ul className="p-pillars mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map(([t, d]) => (
            <li key={t} className="p-pillar glass glass-light p-5">
              <p className="text-[15px] font-semibold text-ink">{t}</p>
              <p className="mt-2 text-[13px] leading-relaxed text-ink/75">{d}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
