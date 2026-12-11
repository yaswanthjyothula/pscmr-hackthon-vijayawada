import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { C } from "../styles/tokens";
import { roughMap, stencilTexture, wearMap } from "./textures";

/** 20 ft ISO container proportions (metres): length 6.06, height 2.59, width 2.44. */
export const L = 6.06, H = 2.59, W = 2.44;
const RIDGES = 34;

export type ContainerHandles = {
  mat: THREE.MeshStandardMaterial | null;
  halo: THREE.Mesh | null;
  edges: THREE.LineSegments | null;
};

type Props = {
  color: string;
  label: string;
  ink: string;
  handles: ContainerHandles;
  onHover?: (over: boolean, e: ThreeEvent<PointerEvent>) => void;
  castShadow?: boolean;
};

/** Procedural shipping container: corrugated sides, rails, corner castings, door bars, worn stencil label. */
export function Container({ color, label, ink, handles, onHover, castShadow = true }: Props) {
  const ridgeRef = useRef<THREE.InstancedMesh>(null);

  const mats = useMemo(() => {
    const base = new THREE.Color(color);
    const body = new THREE.MeshStandardMaterial({ color: base, map: wearMap(), roughnessMap: roughMap(), metalness: 0.45, roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: base.clone().lerp(new THREE.Color(C.INK), 0.45), metalness: 0.5, roughness: 0.55 });
    const casting = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.INK).lerp(new THREE.Color(C.GREY), 0.15), metalness: 0.6, roughness: 0.45 });
    const bar = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.GREY), metalness: 0.8, roughness: 0.3 });
    const stencil = new THREE.MeshStandardMaterial({ map: stencilTexture(label, ink), transparent: true, roughness: 0.7, metalness: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const halo = new THREE.MeshBasicMaterial({ color: C.NAVY, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false });
    const edge = new THREE.LineBasicMaterial({ color: C.NAVY_TINT, transparent: true, opacity: 0, toneMapped: false });
    return { body, dark, casting, bar, stencil, halo, edge };
  }, [color, label, ink]);

  const edgeGeo = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(L + 0.06, H + 0.06, W + 0.06)), []);

  useLayoutEffect(() => {
    const m = ridgeRef.current;
    if (!m) return;
    const o = new THREE.Object3D();
    let i = 0;
    for (const side of [-1, 1]) {
      for (let k = 0; k < RIDGES; k++) {
        const x = -L / 2 + 0.3 + (k * (L - 0.6)) / (RIDGES - 1);
        o.position.set(x, 0, side * (W / 2 + 0.005));
        o.updateMatrix();
        m.setMatrixAt(i++, o.matrix);
      }
    }
    for (const end of [-1]) {
      for (let k = 0; k < 12; k++) {
        const z = -W / 2 + 0.25 + (k * (W - 0.5)) / 11;
        o.position.set(end * (L / 2 + 0.005), 0, z);
        o.rotation.y = Math.PI / 2;
        o.updateMatrix();
        m.setMatrixAt(i++, o.matrix);
        o.rotation.y = 0;
      }
    }
    m.count = i;
    m.instanceMatrix.needsUpdate = true;
  }, []);

  useLayoutEffect(() => {
    handles.mat = mats.body;
    return () => { Object.values(mats).forEach((m) => { m.dispose(); }); edgeGeo.dispose(); };
  }, [mats, handles, edgeGeo]);

  const corners: [number, number, number][] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x * (L / 2 - 0.09), y * (H / 2 - 0.07), z * (W / 2 - 0.09)]);

  return (
    <group
      onPointerOver={(e) => { e.stopPropagation(); onHover?.(true, e); }}
      onPointerOut={(e) => onHover?.(false, e)}
      onPointerMove={(e) => onHover?.(true, e)}
    >
      {/* shell */}
      <mesh castShadow={castShadow} receiveShadow material={mats.body}>
        <boxGeometry args={[L - 0.04, H - 0.2, W - 0.04]} />
      </mesh>
      {/* corrugation */}
      <instancedMesh ref={ridgeRef} args={[undefined, undefined, RIDGES * 2 + 12]} castShadow={castShadow} material={mats.body}>
        <boxGeometry args={[0.085, H - 0.34, 0.07]} />
      </instancedMesh>
      {/* top and bottom rails */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, s * (H / 2 - 0.06), 0]} material={mats.dark} castShadow={castShadow}>
          <boxGeometry args={[L, 0.13, W]} />
        </mesh>
      ))}
      {/* corner posts */}
      {[-1, 1].map((x) => [-1, 1].map((z) => (
        <mesh key={`${x}${z}`} position={[x * (L / 2 - 0.07), 0, z * (W / 2 - 0.07)]} material={mats.dark}>
          <boxGeometry args={[0.15, H, 0.15]} />
        </mesh>
      )))}
      {/* corner castings */}
      {corners.map((p, i) => (
        <mesh key={i} position={p} material={mats.casting}>
          <boxGeometry args={[0.2, 0.15, 0.2]} />
        </mesh>
      ))}
      {/* doors (+x end): seam, locking bars, handles */}
      <mesh position={[L / 2 + 0.002, 0, 0]} material={mats.dark}>
        <boxGeometry args={[0.02, H - 0.3, 0.03]} />
      </mesh>
      {[-0.85, -0.35, 0.35, 0.85].map((z) => (
        <group key={z}>
          <mesh position={[L / 2 + 0.05, 0, z]} material={mats.bar}>
            <cylinderGeometry args={[0.028, 0.028, H - 0.3, 8]} />
          </mesh>
          <mesh position={[L / 2 + 0.09, -0.25, z + (z > 0 ? -0.12 : 0.12)]} material={mats.bar}>
            <boxGeometry args={[0.04, 0.06, 0.3]} />
          </mesh>
        </group>
      ))}
      {/* stencil labels on both long sides */}
      <mesh position={[0, 0.05, W / 2 + 0.05]} material={mats.stencil}>
        <planeGeometry args={[L * 0.82, H * 0.62]} />
      </mesh>
      <mesh position={[0, 0.05, -(W / 2 + 0.05)]} rotation={[0, Math.PI, 0]} material={mats.stencil}>
        <planeGeometry args={[L * 0.82, H * 0.62]} />
      </mesh>
      {/* AI glow: navy halo + light edge outline (opacity driven by the world) */}
      <mesh ref={(m) => { handles.halo = m; }} material={mats.halo} scale={[1.06, 1.12, 1.14]}>
        <boxGeometry args={[L, H, W]} />
      </mesh>
      <lineSegments ref={(l) => { handles.edges = l; }} geometry={edgeGeo} material={mats.edge} />
    </group>
  );
}
