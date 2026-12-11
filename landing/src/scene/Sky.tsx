import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { C } from "../styles/tokens";
import { seg, story } from "../story";

/** Golden-hour sky: a gradient plane fixed to the camera. Dims and warms in the disruption, brightens after Approve. */
export function Sky() {
  const ref = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const mat = useMemo(() => new THREE.ShaderMaterial({
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(C.SKY_TOP) },
      bottom: { value: new THREE.Color(C.CREAM) },
      warm: { value: new THREE.Color(C.ORANGE) },
      ink: { value: new THREE.Color(C.NAVY) },
      white: { value: new THREE.Color(C.WHITE) },
      dim: { value: 0 },
      bright: { value: 0 },
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; uniform vec3 warm; uniform vec3 ink; uniform vec3 white;
      uniform float dim; uniform float bright; varying vec2 vUv;
      void main(){
        float t = smoothstep(0.0, 1.0, vUv.y);
        // golden hour: peach-orange glow overhead fading to cream haze at the horizon
        vec3 high = mix(mix(top, warm, 0.42), ink, 0.08);
        vec3 c = mix(bottom, high, t);
        // haze band near the horizon
        c = mix(c, bottom, 0.35 * (1.0 - smoothstep(0.15, 0.45, vUv.y)));
        // disruption: warmer and dimmer, a little navy dusk at the top
        vec3 dusk = mix(mix(bottom, warm, 0.28), mix(top, ink, 0.22), t);
        c = mix(c, dusk * 0.86, dim);
        c = mix(c, mix(c, white, 0.55), bright);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }), []);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const dimTarget = seg(story.disrupt, 0, 0.3) * (1 - seg(story.agents, 0, 0.5)) * (1 - seg(story.decide, 0.55, 0.8));
    mat.uniforms.dim.value += (dimTarget - mat.uniforms.dim.value) * 0.08;
    const b = seg(story.decide, 0.58, 0.85);
    mat.uniforms.bright.value += (b - mat.uniforms.bright.value) * 0.08;
    // keep the plane glued behind everything, covering the view
    const d = 90;
    const cam = camera as THREE.PerspectiveCamera;
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * d * 1.3;
    m.position.copy(cam.position).add(new THREE.Vector3(0, 0, -d).applyQuaternion(cam.quaternion));
    m.quaternion.copy(cam.quaternion);
    m.scale.set(h * cam.aspect, h, 1);
  });

  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}
