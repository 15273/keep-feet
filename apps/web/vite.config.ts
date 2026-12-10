import { defineConfig } from "vite";

const apiTarget = process.env.VITE_API_PROXY ?? "http://127.0.0.1:3000";

const proxy = {
  "/api": {
    target: apiTarget,
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/api/, ""),
  },
  // OED WebP from API static (/media) — not the JS bundle
  "/media": {
    target: apiTarget,
    changeOrigin: true,
  },
};

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    proxy,
  },
  // preview must proxy too (screenshots / playwright against vite preview)
  preview: {
    host: true,
    port: 4173,
    proxy,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
