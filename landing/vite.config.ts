import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Built for /landing/ so FastAPI can serve it at the site root next to the React app's /assets.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/landing/" : "/",
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: { output: { manualChunks: { three: ["three"], r3f: ["@react-three/fiber", "@react-three/drei", "@react-three/postprocessing", "postprocessing"], gsap: ["gsap", "lenis"] } } },
  },
}));
