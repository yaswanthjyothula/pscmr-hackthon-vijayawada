import { useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { story } from "../story";

gsap.registerPlugin(ScrollTrigger);

export type StoryKey = "disrupt" | "agents" | "coord" | "options" | "decide";

/**
 * Pins a section for `length` (e.g. "+=200%") and reports its scrubbed progress; with a story key it also writes
 * story[key] for the 3D world. When pinning is off (mobile tier or reduced motion) the section scrolls normally and
 * progress tracks its pass through the viewport. With reduced motion progress snaps to 0 or 1, so each scene shows
 * its final state instead of animating.
 */
export function useScrollProgress(ref: RefObject<HTMLElement>, key: StoryKey | undefined, length: string, pin: boolean,
  reduced: boolean, onProgress?: (p: number) => void) {
  const cb = useRef(onProgress);
  cb.current = onProgress;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const st = ScrollTrigger.create({
      trigger: el,
      start: pin ? "top top" : "top 75%",
      end: pin ? length : "bottom 60%",
      pin,
      scrub: reduced ? false : 1,
      anticipatePin: 1,
      invalidateOnRefresh: true,
      onUpdate: (self) => {
        const p = reduced ? (self.progress > 0.02 ? 1 : 0) : self.progress;
        if (key) story[key] = p;
        cb.current?.(p);
      },
    });
    return () => st.kill();
  }, [ref, key, length, pin, reduced]);
}
