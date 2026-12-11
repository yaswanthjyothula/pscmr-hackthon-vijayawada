import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { C } from "../styles/tokens";
import { seg, story } from "../story";

/** Warm sun from top-left, soft fill, rim light for silhouettes, and a local "sunset" environment (no HDR download). */
export function Lights({ shadows }: { shadows: boolean }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const warm = new THREE.Color(C.CREAM).lerp(new THREE.Color(C.WHITE), 0.35);
  const dusk = new THREE.Color(C.ORANGE).lerp(new THREE.Color(C.CREAM), 0.45);
  const col = new THREE.Color();

  useFrame(() => {
    const s = sun.current;
    if (!s) return;
    const dim = seg(story.disrupt, 0, 0.3) * (1 - seg(story.agents, 0, 0.5)) * (1 - seg(story.decide, 0.55, 0.8));
    const bright = seg(story.decide, 0.58, 0.85);
    const target = 2.6 * (1 - 0.35 * dim) * (1 + 0.15 * bright);
    s.intensity += (target - s.intensity) * 0.08;
    col.copy(warm).lerp(dusk, dim);
    s.color.lerp(col, 0.08);
  });

  return (
    <>
      <hemisphereLight args={[C.WHITE, C.CREAM, 0.75]} />
      <directionalLight
        ref={sun}
        position={[-14, 20, 12]}
        intensity={2.6}
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[10, 3, -14]} intensity={1.4} color={C.CREAM} />
      <directionalLight position={[6, -4, 10]} intensity={0.35} color={C.WHITE} />
      <Environment resolution={64} frames={1}>
        <Lightformer form="rect" intensity={2} color={C.CREAM} position={[0, 6, -10]} scale={[20, 6, 1]} />
        <Lightformer form="rect" intensity={1.2} color={C.ORANGE} position={[-12, 1, -6]} scale={[8, 3, 1]} />
        <Lightformer form="rect" intensity={1.5} color={C.WHITE} position={[0, 12, 6]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
      </Environment>
    </>
  );
}
