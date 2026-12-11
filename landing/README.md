# OpenChAIn landing page

Scroll-driven 3D landing page (Vite, React, Three.js via react-three-fiber, GSAP ScrollTrigger, Lenis, Tailwind).
All 3D is built in code: no model or image files. It needs no network, apart from the Clash Display font (from Fontshare; it falls back to Inter).

```
npm install
npm run dev       # http://localhost:5174
npm run build     # type-check + production build into dist/
```

`VITE_APP_URL` sets where "Request demo" points (default http://localhost:8000/).

Every option value, KPI and chart point comes from `src/data/sc1.json`, which
`python scripts/export_landing_data.py` writes from the simulator (SC-1, seed 42). Re-run it after model changes.

Device tiers (`src/hooks/useDeviceTier.ts`):
- high (>= 1280 px): full scene, shadows, bloom, depth of field, vignette
- medium (768-1279 px or <= 4 CPU cores): no shadows or depth of field
- low (< 768 px): two containers in the hero only, no post-processing, no pinning
- no WebGL: a CSS still of the hero

Reduced motion turns off smooth scroll, pinning, sway and shake; each scene shows its final state.
