import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { seg, story } from "../story";
import { letterTexture } from "./textures";
import { C } from "../styles/tokens";

const WORD = "OPENCHAIN";
const Z = -9;

/** Giant white wordmark behind the hanging containers. Letters rise in with a stagger; drifts with scroll (parallax 0.3). */
export function Wordmark3D({ reduced }: { reduced: boolean }) {
  const group = useRef<THREE.Group>(null);
  const { camera, size } = useThree();
  const letters = useMemo(() => WORD.split("").map((ch) => {
    const { tex, aspect } = letterTexture(ch);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    const shadow = new THREE.MeshBasicMaterial({ map: tex, color: C.ORANGE_DARK, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    return { ch, mat, shadow, aspect };
  }), []);

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const cam = camera as THREE.PerspectiveCamera;
    const dist = 22 - Z;
    const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist;
    const viewW = viewH * cam.aspect;
    // fit the word to ~98% of the viewport width at the hero camera distance
    const totalAspect = letters.reduce((a, l) => a + l.aspect.current, 0) + 0.02 * (letters.length - 1);
    const h = Math.min((viewW * 0.98) / totalAspect, viewH * 0.42);
    let x = -(totalAspect * h) / 2;
    const worldPerPx = viewH / size.height;
    const baseY = viewH * 0.17 + story.scroll * 0.3 * worldPerPx;
    const fade = 1 - seg(story.agents, 0.0, 0.3);
    g.children.forEach((m, j) => {
      const i = j >> 1, isShadow = (j & 1) === 0;
      const l = letters[i];
      const w = l.aspect.current * h;
      const t = reduced ? 1 : seg(story.intro, i * 0.045, i * 0.045 + 0.5);
      const rise = 1 - Math.pow(1 - t, 4);
      const off = isShadow ? h * 0.025 : 0;
      m.scale.set(w, h, 1);
      m.position.set(x + w / 2 + off, baseY - (1 - rise) * h * 0.9 - off, Z - (isShadow ? 0.05 : 0));
      const o = rise * fade;
      if (isShadow) l.shadow.opacity = o * 0.22; else l.mat.opacity = o;
      m.visible = o > 0.01;
      if (!isShadow) x += w + 0.02 * h;
    });
  });

  return (
    <group ref={group}>
      {letters.flatMap((l, i) => [
        <mesh key={`s${i}`} material={l.shadow} renderOrder={-6}><planeGeometry args={[1, 1]} /></mesh>,
        <mesh key={`l${i}`} material={l.mat} renderOrder={-5}><planeGeometry args={[1, 1]} /></mesh>,
      ])}
    </group>
  );
}
