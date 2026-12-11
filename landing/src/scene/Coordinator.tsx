import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { QuadraticBezierLine } from "@react-three/drei";
import * as THREE from "three";
import { C } from "../styles/tokens";
import { seg, story } from "../story";

export const CUBE_POS = new THREE.Vector3(0, 0.6, 0);

type LineHandle = { setPoints: (s: THREE.Vector3, e: THREE.Vector3, m?: THREE.Vector3) => void; material: THREE.Material & { dashOffset: number; opacity: number } };

/** Glass "Coordinator" cube, navy data trails from each agent container, conflict sparks that resolve orange -> white. */
export function Coordinator({ sources }: { sources: React.MutableRefObject<THREE.Vector3[]> }) {
  const cube = useRef<THREE.Group>(null);
  const lines = useRef<(LineHandle | null)[]>([]);
  const sparks = useRef<THREE.Group>(null);
  const glass = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: C.WHITE, transmission: 1, thickness: 2.2, roughness: 0.06, envMapIntensity: 1.6, ior: 1.35, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1,
    attenuationColor: new THREE.Color(C.CREAM), attenuationDistance: 6, transparent: true,
  }), []);
  const edgeMat = useMemo(() => new THREE.LineBasicMaterial({ color: C.WHITE, transparent: true, toneMapped: false }), []);
  const edgeGeo = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(3.2, 3.2, 3.2)), []);
  const sparkMat = useMemo(() => new THREE.MeshBasicMaterial({ color: C.ORANGE, toneMapped: false, transparent: true }), []);
  const orange = useMemo(() => new THREE.Color(C.ORANGE).multiplyScalar(2.2), []);
  const white = useMemo(() => new THREE.Color(C.WHITE).multiplyScalar(1.4), []);
  const mid = new THREE.Vector3();
  const spots = useMemo(() => [[-3.2, 2.1, 1], [3.4, 2.0, 0.5], [-3.0, -1.4, 0.8], [3.1, -1.2, 1], [0.2, 3.4, 0.4]], []);

  useFrame((state, dt) => {
    const show = seg(story.coord, 0.05, 0.3) * (1 - seg(story.decide, 0.6, 0.85));
    const trails = seg(story.coord, 0.2, 0.45) * (1 - seg(story.options, 0.1, 0.5)) * (1 - seg(story.decide, 0.5, 0.7));
    const resolve = seg(story.coord, 0.5, 0.85);
    const lift = seg(story.options, 0, 0.5);
    const c = cube.current;
    if (c) {
      const s = 0.001 + show;
      c.scale.setScalar(s);
      c.position.set(CUBE_POS.x, CUBE_POS.y + lift * 3.2, CUBE_POS.z - lift * 3);
      c.rotation.y += dt * 0.25;
      c.rotation.x = 0.5 + Math.sin(state.clock.elapsedTime * 0.4) * 0.1;
      c.rotation.z = 0.3;
      c.visible = show > 0.01;
      edgeMat.opacity = 0.9 * show;
    }
    lines.current.forEach((l, i) => {
      const src = sources.current[i];
      if (!l || !src) return;
      mid.copy(src).lerp(CUBE_POS, 0.5).add(new THREE.Vector3(0, 2.2, 1.5));
      l.setPoints(src, CUBE_POS, mid);
      l.material.dashOffset -= dt * 1.6;
      l.material.opacity = trails;
    });
    const g = sparks.current;
    if (g) {
      sparkMat.color.copy(orange).lerp(white, resolve);
      sparkMat.opacity = trails * (1 - resolve * 0.6);
      g.children.forEach((m, i) => {
        const jitter = (1 - resolve) * 0.18;
        const t = state.clock.elapsedTime * 7 + i * 3;
        m.position.set(spots[i][0] + Math.sin(t) * jitter, spots[i][1] + Math.cos(t * 1.3) * jitter, spots[i][2]);
        const pulse = 1 + Math.sin(t) * 0.25 * (1 - resolve);
        m.scale.setScalar((0.16 + 0.08 * (1 - resolve)) * pulse * (trails > 0.02 ? 1 : 0));
      });
    }
  });

  return (
    <group>
      <group ref={cube} visible={false}>
        <mesh material={glass}>
          <boxGeometry args={[3.2, 3.2, 3.2]} />
        </mesh>
        <lineSegments geometry={edgeGeo} material={edgeMat} />
      </group>
      {[0, 1, 2, 3].map((i) => (
        <QuadraticBezierLine
          key={i}
          ref={(r) => { lines.current[i] = r as unknown as LineHandle; }}
          start={[0, 0, 0]}
          end={[0, 0, 0]}
          color={C.NAVY}
          lineWidth={4}
          dashed
          dashScale={2}
          dashSize={0.6}
          gapSize={0.35}
          transparent
          opacity={0}
        />
      ))}
      <group ref={sparks}>
        {spots.map((_, i) => (
          <mesh key={i} material={sparkMat}>
            <icosahedronGeometry args={[1, 0]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
