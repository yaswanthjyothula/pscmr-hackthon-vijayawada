import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { AGENTS, C } from "../styles/tokens";
import { ease, seg, story } from "../story";
import type { Tier } from "../hooks/useDeviceTier";
import { Container, H, L, type ContainerHandles } from "./Container";
import { Crane, DROP, type RigHandles } from "./Crane";
import { Coordinator, CUBE_POS } from "./Coordinator";

type Pose = { x: number; y: number; z: number; ry: number; rz: number; rig: number };
const P = (x: number, y: number, z: number, ry = 0, rz = 0, rig = 1): Pose => ({ x, y, z, ry, rz, rig });
const GROUND = -8.0;
const REST = GROUND + H / 2;

/** Poses per scene for [demand, supply, inventory, logistics]. */
function poses(narrow: boolean) {
  const hx = narrow ? 0 : 2.6;
  return {
    hero: [P(hx - 0.2, narrow ? 7.4 : 2.9, 0, -0.32), P(hx + 0.4, narrow ? 3.2 : -1.6, 1.2, 0.28), P(-3.4, REST, -3.6, 0.06, 0, 0), P(-2.7, REST + H, -3.6, -0.05, 0, 0)],
    fallen: P(hx + 3.0, REST + 0.25, -1.8, 0.42, 0.2, 1),
    agents: [P(-10.5, 1.6, 0, 0.06), P(-3.5, 1.2, 0, -0.04), P(3.5, 1.6, 0, 0.04), P(10.5, 1.2, 0, -0.06)],
    coord: [P(-9.4, 4.4, -2, 0.32), P(9.4, 4.4, -2, -0.32), P(-9.4, -3.4, -2, -0.28), P(9.4, -3.4, -2, 0.28)],
    options: [P(-19, 9.5, -16, 0.32), P(19, 9.5, -16, -0.32), P(-19, -5, -16, -0.28), P(19, -5, -16, 0.28)],
    final: [P(-3.15, REST - 0.2 + H, -6, 0, 0, 0), P(3.15, REST - 0.2 + H, -6, 0, 0, 0), P(-3.15, REST - 0.2, -6, 0, 0, 0), P(3.15, REST - 0.2, -6, 0, 0, 0)],
  };
}

const mix = (a: Pose, b: Pose, t: number): Pose => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
  ry: a.ry + (b.ry - a.ry) * t, rz: a.rz + (b.rz - a.rz) * t, rig: a.rig + (b.rig - a.rig) * t,
});

type Rig = { anchor: THREE.Group | null; swing: THREE.Group | null; body: THREE.Group | null; c: ContainerHandles; r: RigHandles };

type Props = { tier: Tier; reduced: boolean; onHover: (key: string | null, x: number, y: number) => void };

export function World({ tier, reduced, onHover }: Props) {
  const { camera, size } = useThree();
  const narrow = size.width < 900;
  const POSES = useMemo(() => poses(narrow), [narrow]);
  const rigs = useRef<Rig[]>(AGENTS.map(() => ({ anchor: null, swing: null, body: null, c: { mat: null, halo: null, edges: null }, r: { cable: null, flick: null, hook: null, slings: null } })));
  const sources = useRef<THREE.Vector3[]>(AGENTS.map(() => new THREE.Vector3()));
  const ping = useRef<THREE.Mesh>(null);
  const shadowGroup = useRef<THREE.Group>(null);
  const dust = useRef<THREE.Points>(null);
  const camPos = useRef(new THREE.Vector3(0, 0.6, 22));
  const camLook = useRef(new THREE.Vector3(0, 0.4, 0));
  const shown = useRef(AGENTS.map(() => 0));
  const hovered = useRef<string | null>(null);
  const emissive = useMemo(() => AGENTS.map((a) => new THREE.Color(a.color)), []);
  const showCount = tier === "low" ? 2 : 4;

  const dustGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 70, pos = new Float32Array(n * 3), dir = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.sin(i * 12.9) * 0.4;
      dir[i * 3] = Math.cos(a) * (0.6 + ((i * 37) % 10) / 10);
      dir[i * 3 + 1] = 0.15 + ((i * 53) % 10) / 18;
      dir[i * 3 + 2] = Math.sin(a) * (0.6 + ((i * 71) % 10) / 10);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.userData.dir = dir;
    return g;
  }, []);
  const dustMat = useMemo(() => new THREE.PointsMaterial({ color: C.CREAM, size: 0.45, transparent: true, opacity: 0, depthWrite: false }), []);
  const pingMat = useMemo(() => new THREE.MeshBasicMaterial({ color: C.ORANGE, transparent: true, opacity: 0, toneMapped: false, side: THREE.DoubleSide, depthWrite: false }), []);

  const tmpTarget = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const intro = reduced ? 1 : story.intro;
    const dropT = seg(story.disrupt, 0.3, 0.5);
    const lift = ease.inOut(seg(story.agents, 0, 0.35));
    const toCoord = ease.inOut(seg(story.coord, 0, 0.45));
    const toOpts = ease.inOut(seg(story.options, 0, 0.5));
    const toFinal = ease.inOut(seg(story.decide, 0.6, 0.9));

    rigs.current.forEach((rig, i) => {
      if (!rig.anchor || !rig.swing || !rig.body) return;
      let pose = POSES.hero[i];
      if (i === 1) {
        // supply: snaps and falls (gravity ease-in), tilts on landing
        const fall = ease.in(dropT);
        const f = POSES.fallen;
        pose = { ...pose, x: pose.x + (f.x - pose.x) * dropT, y: pose.y + (f.y - pose.y) * fall, z: pose.z + (f.z - pose.z) * dropT,
          ry: pose.ry + (f.ry - pose.ry) * dropT, rz: f.rz * seg(dropT, 0.6, 1) };
      }
      pose = mix(pose, POSES.agents[i], lift);
      pose = mix(pose, POSES.coord[i], toCoord);
      pose = mix(pose, POSES.options[i], toOpts);
      pose = mix(pose, POSES.final[i], toFinal);

      // visibility: tier limits and the mobile hero
      const want = i < showCount ? 1 : 0;
      shown.current[i] += (want - shown.current[i]) * 0.1;
      rig.anchor.visible = shown.current[i] > 0.02;

      // entrance: hanging containers lower in on their cables with a slight overshoot
      const e = seg(intro, 0.25 + i * 0.08, 0.85 + i * 0.08);
      const enter = (1 - ease.back(e)) * 14 * (POSES.hero[i].rig > 0.5 ? 1 : 0.4);

      const hang = pose.rig;
      rig.anchor.position.set(pose.x, pose.y + DROP + enter, pose.z);
      rig.anchor.rotation.y = pose.ry;
      const swayAmp = reduced ? 0 : THREE.MathUtils.degToRad(1.5) * hang * (i === 1 ? 1 - dropT : 1);
      rig.swing.rotation.z = Math.sin((t * Math.PI * 2) / 4 + i * 1.3) * swayAmp;
      rig.swing.rotation.x = Math.sin((t * Math.PI * 2) / 5.3 + i) * swayAmp * 0.5;
      rig.body.rotation.z = pose.rz;

      // rig: hook lifts away when the container is set down; slings only while attached
      const r = rig.r;
      const fallen = i === 1 ? seg(dropT, 0.85, 1) * (1 - lift) : 0;
      const hookUp = (1 - hang) * 24;
      if (r.hook) { r.hook.position.y = hookUp; r.hook.visible = hang > 0.02 && fallen < 0.5; }
      if (r.slings) r.slings.visible = hang > 0.97 && fallen < 0.5;
      if (r.cable) {
        // supply cable snaps at 30%: the upper part whips up out of frame, a new one lowers when agents lift
        const gap = i === 1 ? ease.out(seg(story.disrupt, 0.3, 0.45)) * (1 - seg(story.agents, 0, 0.3)) * 26 : 0;
        r.cable.position.y = 20.6 + hookUp + gap;
        r.cable.visible = hang > 0.02;
      }
      if (r.flick && i === 1) {
        const ft = seg(story.disrupt, 0.3, 0.55) * (1 - seg(story.agents, 0, 0.05));
        r.flick.visible = ft > 0 && ft < 1;
        r.flick.position.set(ft * 2.5, 2.6 + ft * 5, ft * 1.2);
        r.flick.rotation.set(ft * 1.2, 0, ft * 4.5);
      }

      // AI glow as each agent wakes (scene 3), kept through the coordinator and options
      const glow = seg(story.agents, 0.35 + i * 0.16, 0.43 + i * 0.16) * (1 - seg(story.decide, 0.6, 0.9));
      const c = rig.c;
      if (c.halo) { (c.halo.material as THREE.MeshBasicMaterial).opacity = glow * 0.38; c.halo.visible = glow > 0.01; }
      if (c.edges) (c.edges.material as THREE.LineBasicMaterial).opacity = glow * 0.95;
      if (c.mat) {
        const hov = hovered.current === AGENTS[i].key ? 1 : 0;
        c.mat.emissive.copy(emissive[i]);
        c.mat.emissiveIntensity += ((hov ? 0.22 : 0) - c.mat.emissiveIntensity) * 0.15;
      }

      // trail source for the coordinator: the end of the container nearest the cube
      const toward = Math.sign(CUBE_POS.x - pose.x) || 1;
      sources.current[i].set(pose.x + toward * (L / 2) * Math.cos(pose.ry), pose.y, pose.z);
    });

    // ground shadows only while containers rest on the ground (hero stack, fallen supply, final stack)
    if (shadowGroup.current) shadowGroup.current.visible = lift < 0.05 || toFinal > 0.6;

    // warning ping on the supply container
    const pm = ping.current;
    const sup = rigs.current[1].anchor;
    if (pm && sup) {
      const on = seg(story.disrupt, 0.04, 0.1) * (1 - seg(story.disrupt, 0.3, 0.36));
      const cyc = (t * 0.9) % 1;
      pm.position.set(sup.position.x, sup.position.y - DROP, sup.position.z + 1.8);
      pm.scale.setScalar(3.6 + cyc * 2.6);
      pingMat.opacity = on * (1 - cyc) * 0.9;
      pm.visible = on > 0.01;
    }

    // dust puff on impact
    const dp = dust.current;
    if (dp) {
      const dt2 = seg(story.disrupt, 0.49, 0.78) * (1 - seg(story.agents, 0, 0.1));
      const f = POSES.fallen;
      const arr = dustGeo.attributes.position.array as Float32Array;
      const dir = dustGeo.userData.dir as Float32Array;
      const k = ease.out(dt2) * 4.2;
      for (let j = 0; j < arr.length; j += 3) {
        arr[j] = f.x + dir[j] * k * 1.4;
        arr[j + 1] = GROUND + 0.2 + dir[j + 1] * k * 0.9;
        arr[j + 2] = f.z + dir[j + 2] * k;
      }
      dustGeo.attributes.position.needsUpdate = true;
      dustMat.opacity = dt2 > 0 && dt2 < 1 ? (1 - dt2) * 0.85 : 0;
      dp.visible = dustMat.opacity > 0.01;
    }

    // camera: pull back for the agents, settle in on the stack, pointer parallax, impact shake
    const cams = {
      hero: [new THREE.Vector3(0, 0.6, narrow ? 38 : 22), new THREE.Vector3(narrow ? 0 : 0.6, 0.2, 0)],
      agents: [new THREE.Vector3(0, 2.4, narrow ? 52 : 34), new THREE.Vector3(0, 1.2, 0)],
      coord: [new THREE.Vector3(0, 1.6, narrow ? 46 : 30), new THREE.Vector3(0, 0.8, 0)],
      final: [new THREE.Vector3(0, 0.6, 28), new THREE.Vector3(0, -0.6, -6)],
    };
    tmpTarget.copy(cams.hero[0]).lerp(cams.agents[0], lift).lerp(cams.coord[0], toCoord).lerp(cams.final[0], toFinal);
    tmpLook.copy(cams.hero[1]).lerp(cams.agents[1], lift).lerp(cams.coord[1], toCoord).lerp(cams.final[1], toFinal);
    // during the fall the camera tilts down a little to frame the impact
    const frame = seg(story.disrupt, 0.25, 0.5) * (1 - lift);
    tmpLook.y -= 2.4 * frame;
    tmpTarget.y -= 0.8 * frame;
    if (!reduced) {
      tmpTarget.x += story.pointer.x * 0.9;
      tmpTarget.y += story.pointer.y * 0.5;
    }
    camPos.current.lerp(tmpTarget, reduced ? 1 : Math.min(1, dt * 3.2));
    camLook.current.lerp(tmpLook, reduced ? 1 : Math.min(1, dt * 3.2));
    camera.position.copy(camPos.current);
    if (!reduced) {
      const k = Math.exp(-Math.pow((story.disrupt - 0.5) / 0.02, 2));
      camera.position.x += Math.sin(t * 61) * 0.28 * k;
      camera.position.y += Math.cos(t * 47) * 0.22 * k;
    }
    camera.lookAt(camLook.current);
  });

  const hover = (key: string) => (over: boolean, e: { nativeEvent: PointerEvent }) => {
    hovered.current = over ? key : (hovered.current === key ? null : hovered.current);
    onHover(hovered.current, e.nativeEvent.clientX, e.nativeEvent.clientY);
  };

  return (
    <group>
      {AGENTS.map((a, i) => (
        <group key={a.key} ref={(g) => { rigs.current[i].anchor = g; }}>
          <group ref={(g) => { rigs.current[i].swing = g; }}>
            <Crane handles={rigs.current[i].r} />
            <group position={[0, -DROP, 0]}>
              <group ref={(g) => { rigs.current[i].body = g; }}>
                <Container color={a.color} label={a.label} ink={a.ink} handles={rigs.current[i].c} onHover={hover(a.key)} castShadow={tier === "high"} />
              </group>
            </group>
          </group>
        </group>
      ))}
      <mesh ref={ping} material={pingMat} visible={false}>
        <ringGeometry args={[0.92, 1, 64]} />
      </mesh>
      <points ref={dust} geometry={dustGeo} material={dustMat} visible={false} />
      <Coordinator sources={sources} />
      {tier !== "low" && <group ref={shadowGroup}><ContactShadows position={[0, GROUND, -3]} scale={44} opacity={0.3} blur={2.4} far={2.8} resolution={512} color={C.INK} frames={Infinity} /></group>}
    </group>
  );
}
