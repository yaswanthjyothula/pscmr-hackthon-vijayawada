import { useMemo } from "react";
import * as THREE from "three";
import { C } from "../styles/tokens";
import { stripeMap } from "./textures";
import { H, L, W } from "./Container";

/** Distance from the hook pivot down to the container centre. */
export const DROP = 2.1 + H / 2;
const SLING_TOP = -0.55;

export type RigHandles = {
  cable: THREE.Mesh | null;     // main cable, from the hook up out of frame
  flick: THREE.Mesh | null;     // the short segment that whips away when the cable snaps
  hook: THREE.Group | null;
  slings: THREE.Group | null;
};

const cableMat = () => new THREE.MeshStandardMaterial({ color: C.INK, metalness: 0.6, roughness: 0.4 });

function slingTransform(to: THREE.Vector3) {
  const from = new THREE.Vector3(0, SLING_TOP, 0);
  const mid = from.clone().add(to).multiplyScalar(0.5);
  const dir = to.clone().sub(from);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return { mid, q, len };
}

/** Crane hook (hazard-striped block + hook), main cable and four slings to the container's top corner castings. */
export function Crane({ handles }: { handles: RigHandles }) {
  const m = useMemo(() => {
    const stripe = new THREE.MeshStandardMaterial({ map: stripeMap(), metalness: 0.3, roughness: 0.5 });
    const steel = new THREE.MeshStandardMaterial({ color: C.GREY, metalness: 0.85, roughness: 0.3 });
    return { stripe, steel, cable: cableMat() };
  }, []);
  const slings = useMemo(() => {
    const out = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(slingTransform(new THREE.Vector3(x * (L / 2 - 0.1), -DROP + H / 2, z * (W / 2 - 0.1))));
    return out;
  }, []);

  return (
    <group>
      <mesh ref={(r) => { handles.cable = r; }} material={m.cable} position={[0, 20.6, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 40, 6]} />
      </mesh>
      <mesh ref={(r) => { handles.flick = r; }} material={m.cable} visible={false}>
        <cylinderGeometry args={[0.035, 0.035, 3, 6]} />
      </mesh>
      <group ref={(g) => { handles.hook = g; }}>
        <mesh material={m.stripe} position={[0, 0.2, 0]} castShadow>
          <boxGeometry args={[0.55, 0.8, 0.4]} />
        </mesh>
        <mesh material={m.steel} position={[0, -0.32, 0]} rotation={[0, 0, Math.PI]}>
          <torusGeometry args={[0.2, 0.06, 8, 16, Math.PI * 1.4]} />
        </mesh>
      </group>
      <group ref={(g) => { handles.slings = g; }}>
        {slings.map((s, i) => (
          <mesh key={i} position={s.mid} quaternion={s.q} material={m.cable}>
            <cylinderGeometry args={[0.02, 0.02, s.len, 5]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
