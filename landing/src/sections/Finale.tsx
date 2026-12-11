import { useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { MagneticButton } from "../components/MagneticButton";
import { Logo } from "../components/Nav";
import { APP_URL, C, REPO_URL } from "../styles/tokens";

const WORDS = ["AI proposes.", "Mathematics validates.", "Humans decide."];

/** Scene 10: outlined wordmark fills with orange on scroll; the tagline reveals word by word. */
export function Finale({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || reduced) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(".f-fill", { attr: { width: 0 } }, { attr: { width: 1000 }, ease: "none",
        scrollTrigger: { trigger: ".f-word", start: "top 90%", end: "bottom 70%", scrub: 1 } });
      gsap.fromTo(".f-tag .reveal-line", { yPercent: 110 }, { yPercent: 0, stagger: 0.12, duration: 0.9, ease: "power4.out",
        scrollTrigger: { trigger: ".f-tag", start: "top 80%" } });
    }, root);
    return () => ctx.revert();
  }, [reduced]);

  return (
    <section ref={ref} data-dark aria-label="Get started" className="relative z-10 bg-ink px-3 pb-10 pt-28 text-white md:px-6">
      <div className="mx-auto max-w-[1320px]">
        <svg className="f-word h-auto w-full" viewBox="0 0 1000 150" role="img" aria-label="OpenChAIn">
          <defs>
            <clipPath id="f-clip"><rect className="f-fill" x="0" y="0" width={reduced ? 1000 : 0} height="150" /></clipPath>
          </defs>
          <text x="500" y="125" textAnchor="middle" textLength="990" lengthAdjust="spacingAndGlyphs" fontSize="150" fontWeight="600"
            fontFamily='"Clash Display", "Inter Variable", sans-serif' fill="none" stroke={C.WHITE} strokeOpacity="0.5" strokeWidth="1.5">OPENCHAIN</text>
          <text x="500" y="125" textAnchor="middle" textLength="990" lengthAdjust="spacingAndGlyphs" fontSize="150" fontWeight="600"
            fontFamily='"Clash Display", "Inter Variable", sans-serif' fill={C.ORANGE} clipPath="url(#f-clip)" aria-hidden="true">OPENCHAIN</text>
        </svg>
        <h2 className="f-tag display mt-12 flex flex-wrap gap-x-[0.3em] text-[clamp(2rem,4.6vw,4.5rem)] font-semibold">
          {WORDS.map((w) => <span key={w} className="line-mask"><span className="reveal-line">{w}</span></span>)}
        </h2>
        <div className="mt-10 flex flex-wrap gap-3">
          <MagneticButton href={APP_URL} variant="orange">Request demo</MagneticButton>
          <MagneticButton href={REPO_URL} variant="outline" target="_blank" rel="noreferrer">View on GitHub</MagneticButton>
        </div>
        <footer className="mt-24 flex flex-wrap items-center justify-between gap-4 border-t border-white/15 pt-6 text-[13px] text-white/75">
          <Logo className="text-white" />
          <p>MindSprint 2K26 · Agentic AI · Team Avengers</p>
        </footer>
      </div>
    </section>
  );
}
