import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// Two pages: the operator console and the output window it opens.
export default defineConfig({
  base: "./",
  plugins: [react()],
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
