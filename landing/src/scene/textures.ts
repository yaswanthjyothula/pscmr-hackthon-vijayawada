import * as THREE from "three";
import { C } from "../styles/tokens";

/** Procedural textures, generated once in code (no image files), so the scene works offline. */
let wear: THREE.CanvasTexture | null = null;
let rough: THREE.CanvasTexture | null = null;
let stripes: THREE.CanvasTexture | null = null;

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** Light-grey map that multiplies the container colour: rust streaks under the top rail, dirt near the floor. */
export function wearMap(): THREE.CanvasTexture {
  if (wear) return wear;
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const g = c.getContext("2d")!;
  const r = rand(7);
  g.fillStyle = "rgb(236,236,236)";
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 1400; i++) {
    const v = 200 + r() * 55;
    g.fillStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.3})`;
    g.fillRect(r() * 512, r() * 256, 1 + r() * 3, 1 + r() * 3);
  }
  for (let i = 0; i < 70; i++) {
    const x = r() * 512, len = 20 + r() * 90;
    g.fillStyle = `rgba(120,96,70,${0.05 + r() * 0.12})`;
    g.fillRect(x, 8, 1 + r() * 2.5, len);
  }
  g.fillStyle = "rgba(90,80,70,0.16)";
  g.fillRect(0, 226, 512, 30);
  wear = new THREE.CanvasTexture(c);
  wear.colorSpace = THREE.SRGBColorSpace;
  wear.anisotropy = 4;
  return wear;
}

export function roughMap(): THREE.CanvasTexture {
  if (rough) return rough;
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  const r = rand(11);
  g.fillStyle = "rgb(128,128,128)";
  g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 900; i++) {
    const v = 90 + r() * 120;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(r() * 256, r() * 128, 2 + r() * 6, 1 + r() * 4);
  }
  rough = new THREE.CanvasTexture(c);
  return rough;
}

/** Diagonal hazard stripes for the crane hook block (orange and ink, kept inside the palette). */
export function stripeMap(): THREE.CanvasTexture {
  if (stripes) return stripes;
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = C.ORANGE;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = C.INK;
  for (let i = -128; i < 256; i += 32) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + 128, 128); g.lineTo(i + 128, 128);
    g.fill();
  }
  stripes = new THREE.CanvasTexture(c);
  stripes.colorSpace = THREE.SRGBColorSpace;
  stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
  return stripes;
}

/** Large stencil lettering with a worn, sprayed edge, on a transparent canvas. */
export function stencilTexture(text: string, color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 256;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const draw = () => {
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 1024, 256);
    let size = 190;
    g.font = `700 ${size}px "Clash Display", "Inter Variable", Impact, sans-serif`;
    while (g.measureText(text).width > 960 && size > 60) {
      size -= 6;
      g.font = `700 ${size}px "Clash Display", "Inter Variable", Impact, sans-serif`;
    }
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "6px";
    g.fillText(text, 512, 136);
    // stencil bridges: thin horizontal gaps cut through the letters
    g.globalCompositeOperation = "destination-out";
    g.fillRect(0, 128, 1024, 7);
    // wear: random speckles and scrapes erased from the paint
    const r = rand(text.length * 97);
    for (let i = 0; i < 1800; i++) {
      g.globalAlpha = 0.2 + r() * 0.6;
      g.fillRect(r() * 1024, r() * 256, 1 + r() * 3, 1 + r() * 2);
    }
    for (let i = 0; i < 24; i++) {
      g.globalAlpha = 0.25 + r() * 0.35;
      g.fillRect(r() * 1024, r() * 256, 20 + r() * 80, 1 + r() * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    tex.needsUpdate = true;
  };
  draw();
  // redraw once the display font has loaded
  document.fonts?.load('700 100px "Clash Display"').then(draw).catch(() => undefined);
  return tex;
}

/** One wordmark letter as a texture on a fixed 512px canvas, cropped with UV repeat; aspect = width / height. */
export function letterTexture(ch: string): { tex: THREE.CanvasTexture; aspect: { current: number } } {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const aspect = { current: 0.8 };
  const draw = () => {
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, S, S);
    g.font = `600 ${S * 0.9}px "Clash Display", "Inter Variable", sans-serif`;
    const w = Math.min(S, Math.ceil(g.measureText(ch).width) + 6);
    g.fillStyle = C.WHITE;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillText(ch, S / 2, S * 0.83);
    aspect.current = w / S;
    tex.repeat.set(w / S, 1);
    tex.offset.set((1 - w / S) / 2, 0);
    tex.needsUpdate = true;
  };
  draw();
  document.fonts?.load('600 100px "Clash Display"').then(draw).catch(() => undefined);
  return { tex, aspect };
}
