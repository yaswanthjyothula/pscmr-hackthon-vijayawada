import { Pinned } from "../components/Pinned";
import { GlassPanel } from "../components/GlassPanel";
import { SIM } from "../data";

const LINES = [
  "A supplier fire. Seven days of zero output.",
  "Found out late. Handled in silos. Days of meetings.",
  "Stockouts. Penalties. Panic air freight.",
];

const build = (tl: GSAPTimeline) => {
  tl.fromTo(".d-alert", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.08 }, 0.06)
    .fromTo(".d-panel", { opacity: 0 }, { opacity: 1, duration: 0.05 }, 0.48);
  LINES.forEach((_, i) => {
    tl.fromTo(`.d-line-${i} .reveal-line`, { yPercent: 110 }, { yPercent: 0, duration: 0.12, ease: "power4.out" }, 0.5 + i * 0.14);
  });
  tl.fromTo(".d-cap", { opacity: 0 }, { opacity: 1, duration: 0.08 }, 0.9);
};

/** Scene 2: the supply container's cable snaps and it falls. Text reveals line by line in the second half. */
export function Disruption({ pin, reduced }: { pin: boolean; reduced: boolean }) {
  const d = SIM.disruption;
  return (
    <Pinned id="problem" label="The disruption" storyKey="disrupt" length="+=200%" pin={pin} reduced={reduced} build={build}
      className="flex items-center px-3 md:px-6">
      <div className="mx-auto grid w-full max-w-[1320px] grid-cols-12 gap-6 py-28">
        <div className="col-span-12 md:col-span-7 lg:col-span-6">
          <div className="d-alert glass glass-light inline-flex items-center gap-3 px-4 py-2.5 opacity-0" role="status">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange text-[13px] font-bold text-white" aria-hidden="true">!</span>
            <span className="text-[14px] font-semibold text-ink">Critical · Supplier {d?.supplier} Pune at 0% capacity, days {d?.start_day}–{d?.end_day}</span>
          </div>
          <GlassPanel tone="light" className="d-panel mt-5 p-6 opacity-0 md:p-9">
            {LINES.map((l, i) => (
              <p key={i} className={`d-line-${i} display mt-2 text-[clamp(1.75rem,3.1vw,3rem)] font-semibold text-ink first:mt-0`}>
                <span className="line-mask"><span className="reveal-line block">{l}</span></span>
              </p>
            ))}
            <p className="d-cap mt-8 border-t border-ink/15 pt-4 text-[13px] leading-relaxed text-ink/75 opacity-0">
              Real example: in 2021 a fire at a Renesas chip plant halted a line for over a month and hit carmakers.
              In our scenario the shortfall is <strong className="tabular text-ink">{SIM.shortfall_units.toLocaleString("en-IN")} motor coils</strong> if nobody acts.
            </p>
          </GlassPanel>
        </div>
      </div>
    </Pinned>
  );
}
