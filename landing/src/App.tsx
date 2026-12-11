import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { useDeviceTier } from "./hooks/useDeviceTier";
import { useReducedMotion } from "./hooks/useReducedMotion";
import { story } from "./story";
import { AGENTS } from "./styles/tokens";
import { Nav } from "./components/Nav";
import { Preloader } from "./components/Preloader";
import { Hero } from "./sections/Hero";
import { Disruption } from "./sections/Disruption";
import { Agents } from "./sections/Agents";
import { Coordinator } from "./sections/Coordinator";
import { Options } from "./sections/Options";
import { Decide } from "./sections/Decide";
import { Impact } from "./sections/Impact";
import { Proof } from "./sections/Proof";
import { Team } from "./sections/Team";
import { Finale } from "./sections/Finale";

gsap.registerPlugin(ScrollTrigger);
const Scene = lazy(() => import("./scene/Scene"));

/** No-WebGL fallback: a still composition of the hero (sky, wordmark, two containers) in plain CSS. */
function StaticHero() {
  return (
    <div className="fixed inset-0 overflow-hidden bg-cream" aria-hidden="true">
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#F7F3EA,#FEEECA)]" />
      <p className="display absolute inset-x-0 top-[16vh] text-center text-[19vw] font-semibold text-white">OPENCHAIN</p>
      <div className="absolute left-[52%] top-[30vh] h-[16vh] w-[38vw] rotate-[-3deg] rounded-sm bg-orange" />
      <div className="absolute left-[56%] top-[52vh] h-[16vh] w-[38vw] rotate-[2deg] rounded-sm bg-navy" />
    </div>
  );
}

export default function App() {
  const tier = useDeviceTier();
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);
  const [tip, setTip] = useState<{ key: string; x: number; y: number } | null>(null);
  const pin = !reduced && (tier === "high" || tier === "medium");
  const webgl = tier !== "none";

  // smooth scroll (Lenis) driven by GSAP's ticker so ScrollTrigger stays in sync
  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({ lerp: 0.1 });
    lenis.on("scroll", ScrollTrigger.update);
    const raf = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => { gsap.ticker.remove(raf); lenis.destroy(); };
  }, [reduced]);

  useEffect(() => {
    const onScroll = () => { story.scroll = window.scrollY; };
    const onMove = (e: PointerEvent) => {
      story.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      story.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("pointermove", onMove); };
  }, []);

  // pause the 3D layer once the story moves past it (mobile: after the hero)
  useLayoutEffect(() => {
    const st = ScrollTrigger.create({
      trigger: pin ? "#impact" : "#problem",
      start: "top 80%",
      onEnter: () => setActive(false),
      onLeaveBack: () => setActive(true),
    });
    const fonts = document.fonts?.ready.then(() => ScrollTrigger.refresh());
    void fonts;
    return () => st.kill();
  }, [pin]);

  useEffect(() => { ScrollTrigger.refresh(); }, [tier, reduced]);

  const onHover = useCallback((key: string | null, x: number, y: number) => {
    story.hovered = key;
    setTip(key ? { key, x, y } : null);
  }, []);
  const onReady = useCallback(() => setReady(true), []);
  const agent = tip ? AGENTS.find((a) => a.key === tip.key) : null;

  return (
    <>
      <a href="#main" className="skip glass glass-light px-4 py-2 text-[14px] font-semibold text-ink">Skip to content</a>
      <Preloader onDone={onReady} />
      <div className={`fixed inset-0 z-0 transition-opacity duration-700 ${active ? "opacity-100" : "opacity-0"}`}>
        {webgl ? <Suspense fallback={<StaticHero />}><Scene tier={tier} reduced={reduced} active={active} onHover={onHover} /></Suspense> : <StaticHero />}
      </div>
      {agent && tip && (
        <div className="glass glass-light pointer-events-none fixed z-40 max-w-[240px] px-4 py-3" style={{ left: tip.x + 18, top: tip.y + 18 }} role="tooltip">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-ink">
            <span className="rounded bg-navy px-1.5 py-px text-[10px] font-bold text-white">AI</span>{agent.name}
          </p>
          <p className="mt-1 text-[13px] text-ink/80">{agent.role}</p>
        </div>
      )}
      <Nav />
      <main id="main">
        <Hero ready={ready} reduced={reduced} />
        <Disruption pin={pin} reduced={reduced} />
        <Agents pin={pin} reduced={reduced} />
        <Coordinator pin={pin} reduced={reduced} />
        <Options pin={pin} reduced={reduced} stacked={!pin} />
        <Decide pin={pin} reduced={reduced} />
        <Impact pin={pin} reduced={reduced} horizontal={pin} />
        <Proof reduced={reduced} />
        <Team />
        <Finale reduced={reduced} />
      </main>
      <div className="grain" aria-hidden="true" />
    </>
  );
}
