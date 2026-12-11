import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { C } from "../styles/tokens";

const PUFFS = [
  { x: -26, y: 9, z: -38, s: 2.4 }, { x: 14, y: 12, z: -46, s: 3.0 }, { x: 34, y: 4, z: -40, s: 2.2 },
  { x: -40, y: -1, z: -50, s: 3.2 }, { x: 2, y: -5, z: -34, s: 1.8 }, { x: -12, y: 15, z: -55, s: 3.4 },
];

/** A few slow-drifting low-poly clouds (flat-shaded icosahedron clusters). */
export function Clouds({ count = 6 }: { count?: number }) {
  const group = useRef<THREE.Group>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: C.WHITE, emissive: new THREE.Color(C.CREAM), emissiveIntensity: 0.35, flatShading: true, roughness: 1, metalness: 0 }), []);
  const geo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const clusters = useMemo(() => PUFFS.slice(0, count).map((p, i) => ({
    ...p,
    parts: Array.from({ length: 5 }, (_, k) => ({
      x: (k - 2) * 1.1 * p.s * 0.55, y: Math.sin(k * 1.7 + i) * 0.35 * p.s, z: Math.cos(k * 2.3) * 0.4 * p.s,
      s: p.s * (0.55 + ((k * 37 + i * 11) % 10) / 22),
    })),
  })), [count]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    g.children.forEach((c, i) => {
      c.position.x += dt * (0.12 + i * 0.02);
      if (c.position.x > 60) c.position.x = -60;
    });
  });

  return (
    <group ref={group}>
      {clusters.map((c, i) => (
        <group key={i} position={[c.x, c.y, c.z]}>
          {c.parts.map((p, k) => <mesh key={k} geometry={geo} material={mat} position={[p.x, p.y, p.z]} scale={[p.s, p.s * 0.62, p.s * 0.8]} />)}
        </group>
      ))}
    </group>
  );
}
