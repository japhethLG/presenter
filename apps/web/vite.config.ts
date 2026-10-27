import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// The sync server (apps/server) runs beside the dev and preview servers.
const api = { "/api": `http://127.0.0.1:${process.env.PRESENTER_API_PORT ?? 8790}` };

// Pages: the operator console and the output and stage windows it opens.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { proxy: api },
  preview: { proxy: api },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        output: resolve(import.meta.dirname, "output.html"),
        stage: resolve(import.meta.dirname, "stage.html"),
        // test-only: tools/e2e/render.mjs compares it with EasyWorship's renders
        render: resolve(import.meta.dirname, "render.html"),
      },
    },
  },
});
