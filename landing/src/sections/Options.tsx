import { Pinned } from "../components/Pinned";
import { SIM, OPTION_KEYS, lakh, pct } from "../data";

const FAN = [{ x: -108, r: -7 }, { x: 0, r: 0 }, { x: 108, r: 7 }];

const build = (tl: GSAPTimeline) => {
  tl.fromTo(".o-head", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.12 }, 0.05);
  FAN.forEach((f, i) => {
    tl.fromTo(`.o-card-${i}`, { xPercent: 0, rotate: 0, scale: 0.6, opacity: 0, y: 60 },
      { xPercent: f.x, rotate: f.r, scale: 1, opacity: 1, y: 0, duration: 0.35, ease: "power2.inOut" }, 0.15);
  });
  tl.to(".o-card-2", { rotate: 0, y: -24, scale: 1.05, duration: 0.2, ease: "power2.inOut" }, 0.6)
    .to(".o-card-2 .o-ring", { opacity: 1, duration: 0.15 }, 0.62)
    .fromTo(".o-note", { opacity: 0 }, { opacity: 1, duration: 0.1 }, 0.75);
};

/** Scene 5: three plan options fan out from the cube; C (recommended) lifts forward. Values are simulator output. */
export function Options({ pin, reduced, stacked }: { pin: boolean; reduced: boolean; stacked: boolean }) {
  const rec = SIM.recommended;
  return (
    <Pinned label="Three plan options" storyKey="options" length="+=120%" pin={pin} reduced={reduced} build={stacked ? undefined : build}
      className="flex flex-col items-center justify-center px-3 py-28 md:px-6">
      <div className={`o-head text-center ${stacked ? "" : "opacity-0"}`}>
        <p className="eyebrow text-ink">Three options, one trade-off</p>
        <h2 className="display mt-3 text-[clamp(2rem,4vw,3.75rem)] font-semibold text-ink">Cost or service? You see both.</h2>
      </div>
      <div className={`mt-10 w-full max-w-[1100px] ${stacked ? "grid gap-4" : "relative h-[340px]"}`}>
        {OPTION_KEYS.map((k, i) => {
          const o = SIM.options[k];
          const isRec = k === rec;
          return (
            <div key={k} className={stacked ? "" : "pointer-events-none absolute inset-x-0 top-0 flex justify-center"}>
            <article aria-label={`Option ${k}`}
              className={`o-card-${i} glass glass-light pointer-events-auto relative p-6 ${stacked ? "" : "w-[min(320px,30vw)] opacity-0"} ${isRec && stacked ? "ring-2 ring-orange" : ""}`}>
              {isRec && !stacked && <span className="o-ring pointer-events-none absolute inset-[-2px] rounded-[22px] opacity-0 ring-2 ring-orange shadow-[0_0_40px_rgba(233,80,16,0.25)]" aria-hidden="true" />}
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-semibold text-ink">{k} · {o.label}</h3>
                {isRec && <span className="rounded-full border border-orange bg-white px-2.5 py-0.5 text-[11px] font-bold text-orange-dark">Recommended</span>}
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-4">
                <div><dt className="text-[12px] text-ink/70">Fill rate, 42 days</dt><dd className="display text-[2.25rem] font-semibold text-ink tabular">{pct(o.fill_rate)}</dd></div>
                <div><dt className="text-[12px] text-ink/70">Extra cost</dt><dd className="display text-[2.25rem] font-semibold text-ink tabular">+{lakh(o.extra_cost_inr).replace(" lakh", "L")}</dd></div>
                <div><dt className="text-[12px] text-ink/70">Key accounts</dt><dd className="text-[15px] font-semibold text-ink tabular">{pct(o.fill_rate_key, 0)} served</dd></div>
                <div><dt className="text-[12px] text-ink/70">Confidence</dt><dd className="text-[15px] font-semibold text-ink tabular">{pct(o.confidence, 0)}</dd></div>
              </dl>
            </article>
            </div>
          );
        })}
      </div>
      <p className={`o-note mt-8 max-w-[62ch] text-center text-[13px] text-ink/75 ${stacked ? "" : "opacity-0"}`}>
        Simulator output for scenario SC-1, seed 42: the 7-day S1 shutdown. Extra cost is versus doing nothing; ₹ in lakh (L).
      </p>
    </Pinned>
  );
}
