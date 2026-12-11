import { Pinned } from "../components/Pinned";
import { AGENTS } from "../styles/tokens";
import { SIM, pct } from "../data";

const KEY: Record<string, keyof typeof SIM.agents> = { demand: "demand", supply: "supplier_risk", inventory: "inventory", logistics: "logistics" };

const build = (tl: GSAPTimeline) => {
  tl.fromTo(".a-head", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.1 }, 0.12);
  AGENTS.forEach((_, i) => {
    const at = 0.35 + i * 0.16;
    tl.fromTo(`.a-card-${i}`, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.08, ease: "power4.out" }, at)
      .fromTo(`.a-card-${i} .a-fill`, { scaleX: 0 }, { scaleX: 1, duration: 0.1, ease: "power2.out" }, at + 0.03);
  });
};

/** Scene 3: the containers line up in mid-air; each wakes with a navy glow and its card slides in. */
export function Agents({ pin, reduced }: { pin: boolean; reduced: boolean }) {
  return (
    <Pinned id="agents" label="The four agents" storyKey="agents" length="+=200%" pin={pin} reduced={reduced} build={build}
      className="flex flex-col justify-between px-3 pb-6 pt-28 md:px-6">
      <div className="a-head mx-auto w-full max-w-[1320px] opacity-0">
        <p className="eyebrow flex items-center gap-2 text-ink"><span className="h-2 w-2 rounded-full bg-navy" aria-hidden="true" />The agents wake up</p>
        <h2 className="display mt-3 max-w-[18ch] text-[clamp(2rem,4vw,3.75rem)] font-semibold text-ink">Four specialists. Each one only proposes.</h2>
      </div>
      <ol className="mx-auto mt-8 grid w-full md:mt-[40vh] max-w-[1320px] grid-cols-1 gap-3 sm:grid-cols-2 lg:mt-0 lg:grid-cols-4">
        {AGENTS.map((a, i) => {
          const s = SIM.agents[KEY[a.key]];
          return (
            <li key={a.key} className={`a-card-${i} glass glass-light p-5 opacity-0`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-sm ring-1 ring-ink/20" style={{ background: a.color }} aria-hidden="true" />
                  <span className="text-[15px] font-semibold text-ink">{a.name}</span>
                </span>
                <span className="rounded-md bg-navy px-2 py-0.5 text-[11px] font-bold tracking-wider text-white">AI</span>
              </div>
              <p className="mt-3 text-[14px] leading-snug text-ink/80">{a.role}</p>
              <div className="mt-4 flex items-center gap-3 text-[12px] text-ink/75">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-grey/70" aria-hidden="true">
                  <span className="a-fill block h-full origin-left rounded-full bg-navy" style={{ width: pct(s.confidence ?? 0, 0) }} />
                </span>
                <span className="tabular whitespace-nowrap font-semibold text-ink">{s.proposals} proposals · {pct(s.confidence ?? 0, 0)} confidence</span>
              </div>
            </li>
          );
        })}
      </ol>
    </Pinned>
  );
}
