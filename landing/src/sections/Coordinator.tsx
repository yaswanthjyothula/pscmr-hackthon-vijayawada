import { Pinned } from "../components/Pinned";
import { GlassPanel } from "../components/GlassPanel";
import { SIM } from "../data";

const build = (tl: GSAPTimeline) => {
  tl.fromTo(".c-head", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.12 }, 0.1)
    .fromTo(".c-step", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.08, stagger: 0.12 }, 0.35)
    .fromTo(".c-cap", { opacity: 0 }, { opacity: 1, duration: 0.1 }, 0.72);
};

/** Scene 4: the glass coordinator cube; navy trails flow in, orange conflict sparks resolve to white. */
export function Coordinator({ pin, reduced }: { pin: boolean; reduced: boolean }) {
  const steps = [
    [SIM.proposals, "proposals from 4 agents"],
    [SIM.conflicts, "conflicts flagged"],
    [SIM.candidates, "candidate actions"],
    [3, "validated plan options"],
  ] as const;
  return (
    <Pinned id="how" label="The coordinator" storyKey="coord" length="+=150%" pin={pin} reduced={reduced} build={build}
      className="flex flex-col justify-between px-3 pb-8 pt-28 md:px-6">
      <div className="c-head mx-auto w-full max-w-[1320px] text-center opacity-0">
        <p className="eyebrow text-ink">The coordinator</p>
        <h2 className="display mx-auto mt-3 max-w-[20ch] text-[clamp(2rem,4vw,3.75rem)] font-semibold text-ink">Mathematics checks every proposal.</h2>
      </div>
      <div className="mx-auto mt-8 w-full max-w-[980px] md:mt-0">
        <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {steps.map(([n, l]) => (
            <li key={l} className="c-step glass glass-light p-4 text-center opacity-0">
              <div className="display text-[clamp(1.75rem,2.6vw,2.5rem)] font-semibold text-ink tabular">{n}</div>
              <div className="text-[13px] text-ink/75">{l}</div>
            </li>
          ))}
        </ol>
        <GlassPanel tone="dark" className="c-cap mx-auto mt-4 max-w-[760px] px-6 py-4 text-center text-[15px] font-medium opacity-0">
          Conflicts resolved by mathematical optimization: capacity, lead time, cost, service level.
        </GlassPanel>
      </div>
    </Pinned>
  );
}
