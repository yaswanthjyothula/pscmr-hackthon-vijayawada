import { Canvas } from "@react-three/fiber";
import { Suspense } from "react";
import * as THREE from "three";
import { C } from "../styles/tokens";
import { DPR, type Tier } from "../hooks/useDeviceTier";
import { Sky } from "./Sky";
import { Clouds } from "./Clouds";
import { Lights } from "./Lights";
import { Effects } from "./Effects";
import { Wordmark3D } from "./Wordmark3D";
import { World } from "./World";

type Props = { tier: Tier; reduced: boolean; active: boolean; onHover: (key: string | null, x: number, y: number) => void };

/** The fixed 3D layer behind the page. Paused (frameloop "never") once the story scrolls past it. */
export default function Scene({ tier, reduced, active, onHover }: Props) {
  return (
    <Canvas
      aria-label="3D animation of shipping containers representing AI agents"
      role="img"
      dpr={DPR[tier]}
      frameloop={active ? "always" : "never"}
      shadows={tier === "high"}
      camera={{ fov: 35, near: 0.5, far: 200, position: [0, 0.6, 22] }}
      gl={{ antialias: tier !== "high", powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      onCreated={({ scene }) => { scene.fog = new THREE.Fog(C.CREAM, 45, 130); }}
    >
      <Suspense fallback={null}>
        <Sky />
        <Lights shadows={tier === "high"} />
        <Clouds count={tier === "high" ? 6 : tier === "medium" ? 4 : 2} />
        <Wordmark3D reduced={reduced} />
        <World tier={tier} reduced={reduced} onHover={onHover} />
        <Effects tier={tier} />
      </Suspense>
    </Canvas>
  );
}
