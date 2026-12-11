import { useEffect, useRef, type AnchorHTMLAttributes, type ReactNode } from "react";
import { gsap } from "gsap";
import { prefersReducedMotion } from "../hooks/useReducedMotion";

type Variant = "ink" | "glass" | "orange" | "outline";
const STYLES: Record<Variant, string> = {
  ink: "bg-ink text-white hover:bg-navy",
  glass: "glass glass-light text-ink hover:bg-white",
  orange: "bg-orange text-white hover:bg-orange-dark",
  outline: "border border-white/60 text-white hover:border-orange hover:text-orange",
};

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; children: ReactNode };

/** Pulls toward the pointer within 40px (strength 0.35). Plain link on touch and with reduced motion. */
export function MagneticButton({ variant = "ink", className = "", children, ...rest }: Props) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || window.matchMedia("(pointer: coarse)").matches) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = e.clientX - cx, dy = e.clientY - cy;
      const near = Math.abs(dx) < r.width / 2 + 40 && Math.abs(dy) < r.height / 2 + 40;
      gsap.to(el, { x: near ? dx * 0.35 : 0, y: near ? dy * 0.35 : 0, duration: near ? 0.25 : 0.6, ease: near ? "power2.out" : "elastic.out(1, 0.5)" });
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return (
    <a ref={ref} className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-colors duration-300 ${STYLES[variant]} ${className}`} {...rest}>
      {children}
    </a>
  );
}
