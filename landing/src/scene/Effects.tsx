import { Bloom, DepthOfField, EffectComposer, Vignette } from "@react-three/postprocessing";
import type { Tier } from "../hooks/useDeviceTier";

/** Post-processing by tier: bloom + vignette on desktop and tablet, depth of field on desktop only.
 *  Film grain is a CSS overlay (globals.css) so it also covers the glass UI. */
export function Effects({ tier }: { tier: Tier }) {
  if (tier === "low" || tier === "none") return null;
  return tier === "high" ? (
    <EffectComposer multisampling={4}>
      <Bloom luminanceThreshold={0.85} intensity={0.35} mipmapBlur />
      <DepthOfField focusDistance={0.012} focalLength={0.06} bokehScale={1.6} />
      <Vignette offset={0.3} darkness={0.42} />
    </EffectComposer>
  ) : (
    <EffectComposer multisampling={0}>
      <Bloom luminanceThreshold={0.85} intensity={0.3} mipmapBlur />
      <Vignette offset={0.3} darkness={0.42} />
    </EffectComposer>
  );
}
