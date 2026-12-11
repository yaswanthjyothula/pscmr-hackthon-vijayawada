import { Pinned } from "../components/Pinned";
import { SIM } from "../data";

const build = (tl: GSAPTimeline) => {
  tl.fromTo(".dc-head", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.12 }, 0.05)
    .fromTo(".dc-btn", { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.15, ease: "power4.out" }, 0.15)
    .to(".dc-btn", { scale: 0.96, duration: 0.04 }, 0.58)
    .to(".dc-btn", { scale: 1, duration: 0.06 }, 0.62)
    .fromTo(".dc-ripple", { scale: 0.6, opacity: 0.8 }, { scale: 3.2, opacity: 0, duration: 0.25, ease: "power2.out" }, 0.6)
    .fromTo(".dc-done", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.1 }, 0.66)
    .fromTo(".dc-cap", { opacity: 0 }, { opacity: 1, duration: 0.1 }, 0.72);
};

/** Scene 6: the planner approves; the containers settle into an orderly stack and the sky brightens. */
export function Decide({ pin, reduced }: { pin: boolean; reduced: boolean }) {
  return (
    <Pinned label="The human decides" storyKey="decide" length="+=120%" pin={pin} reduced={reduced} build={build}
      className="flex flex-col items-center px-3 pt-28 md:px-6">
      <div className="dc-head text-center opacity-0">
        <p className="eyebrow text-ink">The human decides</p>
        <h2 className="display mt-3 text-[clamp(2rem,4vw,3.75rem)] font-semibold text-ink">One click. Fully accountable.</h2>
      </div>
      <div className="relative mt-10 flex items-center justify-center">
        <span className="dc-ripple pointer-events-none absolute h-24 w-64 rounded-full border-2 border-orange opacity-0" aria-hidden="true" />
        <div className="dc-btn flex h-24 w-64 items-center justify-center rounded-full bg-ink text-[22px] font-semibold text-white opacity-0" aria-hidden="true">
          Approve option {SIM.recommended}
        </div>
      </div>
      <p className="dc-done glass glass-light mt-6 px-4 py-2 text-[14px] font-semibold text-ink opacity-0">
        <span className="mr-2 inline-block h-2 w-2 rounded-full bg-orange align-middle" aria-hidden="true" />Approved · logged to the audit trail
      </p>
      <p className="dc-cap mt-4 max-w-[40ch] text-center text-[16px] font-medium text-ink opacity-0">
        Nothing executes without a human. Every decision is logged.
      </p>
    </Pinned>
  );
}
