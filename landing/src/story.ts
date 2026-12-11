/**
 * Shared scroll state. ScrollTrigger writes scene progress (0..1) here; the 3D world reads it every frame
 * and damps toward it, so the film scrubs smoothly forwards and backwards without React re-renders.
 */
export const story = {
  intro: 0,      // entrance after the preloader
  disrupt: 0,    // scene 2
  agents: 0,     // scene 3
  coord: 0,      // scene 4
  options: 0,    // scene 5
  decide: 0,     // scene 6
  scroll: 0,     // page scroll in px (wordmark parallax)
  canvas: 1,     // 1 = 3D visible, 0 = faded out (sections 7+)
  pointer: { x: 0, y: 0 },
  hovered: null as string | null,
};

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const seg = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
export const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 4),
  in: (t: number) => t * t,
  back: (t: number) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};
