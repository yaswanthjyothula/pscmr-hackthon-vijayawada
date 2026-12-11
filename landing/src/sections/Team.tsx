import { useRef, type PointerEvent } from "react";
import { prefersReducedMotion } from "../hooks/useReducedMotion";

const TEAM = [
  { name: "Yaswanth", role: "Team lead · Backend · Workflow" },
  { name: "Narshima", role: "Frontend developer" },
  { name: "Maruthi", role: "Research · Testing" },
];

function Card({ name, role }: { name: string; role: string }) {
  const ref = useRef<HTMLLIElement>(null);
  const move = (e: PointerEvent) => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(800px) rotateY(${px * 10}deg) rotateX(${-py * 10}deg)`;
    el.style.setProperty("--shine", `${(px + 0.5) * 100}%`);
  };
  const leave = () => { if (ref.current) ref.current.style.transform = ""; };
  return (
    <li ref={ref} onPointerMove={move} onPointerLeave={leave}
      className="group relative overflow-hidden rounded-[20px] border border-ink/10 bg-white p-7 transition-transform duration-300 ease-out">
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "linear-gradient(105deg, transparent calc(var(--shine, 50%) - 18%), rgba(254,238,202,0.7) var(--shine, 50%), transparent calc(var(--shine, 50%) + 18%))" }} />
      <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-ink text-[22px] font-semibold text-white" aria-hidden="true">{name[0]}</div>
      <p className="display relative mt-6 text-[1.75rem] font-semibold text-ink">{name}</p>
      <p className="relative mt-1 text-[14px] text-ink/75">{role}</p>
    </li>
  );
}

/** Scene 9: Team Avengers. */
export function Team() {
  return (
    <section id="team" aria-label="Team" className="relative z-10 bg-sky-top px-3 pb-28 md:px-6">
      <div className="mx-auto max-w-[1100px]">
        <p className="eyebrow text-ink">Team Avengers</p>
        <h2 className="display mt-3 text-[clamp(2rem,4vw,3.75rem)] font-semibold text-ink">Who built it.</h2>
        <ul className="mt-10 grid gap-4 md:grid-cols-3">
          {TEAM.map((t) => <Card key={t.name} {...t} />)}
        </ul>
      </div>
    </section>
  );
}
