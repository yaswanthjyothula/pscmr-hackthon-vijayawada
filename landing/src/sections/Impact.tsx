import { Pinned } from "../components/Pinned";
import { SIM, pct } from "../data";

const PANELS = [
  { from: "2–3 days", to: "~30 min", line: "Time to an approved plan", note: "Estimate: planner workflow model, not measured." },
  { from: "~128 h", to: "~9 h", line: "Planner effort per disruption", note: "Estimate: assumption-based effort model." },
  { from: pct(SIM.kpis["Reorder rule"].fill_rate_key, 0), to: pct(SIM.options[SIM.recommended as "A" | "B" | "C"].fill_rate_key, 0),
    line: "Key-account fill rate vs the reorder rule", note: "Simulator output: scenario SC-1, seed 42." },
];

const build = (tl: GSAPTimeline, root: HTMLElement) => {
  const track = root.querySelector<HTMLElement>(".i-track");
  if (!track) return;
  tl.to(track, { x: () => -(track.scrollWidth - window.innerWidth), duration: 1, ease: "none" }, 0);
};

/** Scene 7: sideways scroll through three oversized stat panels. Vertical stack on mobile and with reduced motion. */
export function Impact({ pin, reduced, horizontal }: { pin: boolean; reduced: boolean; horizontal: boolean }) {
  return (
    <Pinned id="impact" label="Impact" length="+=250%" pin={pin && horizontal} reduced={reduced} build={horizontal ? build : undefined}
      className="bg-cream">
      <div className={horizontal ? "i-track flex h-[100svh] w-max items-center gap-8 pl-[6vw] pr-[6vw]" : "flex flex-col gap-6 px-4 py-24"}>
        <div className={horizontal ? "w-[34vw] shrink-0" : ""}>
          <p className="eyebrow text-ink">Impact</p>
          <h2 className="display mt-3 text-[clamp(2.25rem,4.4vw,4.25rem)] font-semibold text-ink">What changes for the planner.</h2>
        </div>
        {PANELS.map((p) => (
          <article key={p.line} className={`glass glass-light flex flex-col justify-between p-8 md:p-12 ${horizontal ? "h-[64vh] w-[72vw] shrink-0 md:w-[58vw]" : ""}`}>
            <p className="text-[15px] font-semibold text-ink">{p.line}</p>
            <p className="display mt-6 flex flex-wrap items-baseline gap-x-6 text-[clamp(3rem,9vw,9rem)] font-semibold text-ink tabular">
              <span className="text-ink/45">{p.from}</span><span className="text-orange" aria-label="to">→</span><span>{p.to}</span>
            </p>
            <p className="mt-6 text-[13px] text-ink/75">{p.note}</p>
          </article>
        ))}
      </div>
    </Pinned>
  );
}
