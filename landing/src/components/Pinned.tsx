import { useLayoutEffect, useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { useScrollProgress, type StoryKey } from "../hooks/useScrollProgress";

type Props = {
  id?: string;
  storyKey?: StoryKey;
  length: string;
  pin: boolean;
  reduced: boolean;
  className?: string;
  label?: string;
  dark?: boolean;
  /** Add tweens to a paused 0..1 timeline; the scroll position scrubs it. */
  build?: (tl: gsap.core.Timeline, root: HTMLElement) => void;
  children: ReactNode;
};

/** A full-viewport scene. Pinned and scrubbed on capable devices; with reduced motion it shows its final state. */
export function Pinned({ id, storyKey, length, pin, reduced, className = "", label, dark, build, children }: Props) {
  const ref = useRef<HTMLElement>(null);
  const tl = useRef<gsap.core.Timeline | null>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !build) return;
    const ctx = gsap.context(() => {
      const t = gsap.timeline({ paused: true, defaults: { ease: "none" } });
      build(t, root);
      t.set({}, {}, 1);
      t.progress(reduced ? 1 : 0);
      tl.current = t;
    }, root);
    return () => { ctx.revert(); tl.current = null; };
  }, [build, reduced]);

  useScrollProgress(ref, storyKey, length, pin, reduced, (p) => { tl.current?.progress(reduced ? 1 : p); });

  return (
    <section ref={ref} id={id} aria-label={label} data-dark={dark ? "" : undefined}
      className={`relative z-10 min-h-[100svh] w-full overflow-hidden ${className}`}>
      {children}
    </section>
  );
}
