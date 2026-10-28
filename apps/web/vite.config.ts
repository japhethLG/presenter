import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

// The sync server (apps/server) runs beside the dev and preview servers.
const api = { "/api": `http://127.0.0.1:${process.env.PRESENTER_API_PORT ?? 8790}` };

/**
 * Writes sw.js, the offline copy (sw.js beside this file), with the list of
 * this build's files and a version that changes whenever any of them does.
 */
const PAGES = ["index", "plan", "output", "stage", "songs"];

/** The pages people open by address: /plan, /songs, /songs/<song> (deploy/Caddyfile does the same on the site). */
export function routePage(path: string): string | null {
  // the pages' files asked for one folder down (a preload scanner reads ./assets/… before the page sets its base)
  const nested = /^\/(?:songs|plan)\/((?:assets\/|icon|manifest\.webmanifest).*)$/.exec(path);
  if (nested) return `/${nested[1]}`;
  if (/^\/plan\/?$/.test(path)) return "/plan.html";
  if (/^\/songs(\/.*)?$/.test(path)) return "/songs.html";
  return null;
}

function pageRoutes(): Plugin {
  const route = (req: { url?: string }, _res: unknown, next: () => void) => {
    const [path = "", query] = (req.url ?? "").split("?");
    const page = routePage(path);
    if (page) req.url = page + (query ? `?${query}` : "");
    next();
  };
  return {
    name: "page-routes",
    configureServer: (server) => void server.middlewares.use(route),
    configurePreviewServer: (server) => void server.middlewares.use(route),
  };
}

function offlineCopy(): Plugin {
  return {
    name: "offline-copy",
    apply: "build",
    generateBundle(_, bundle) {
      const publicDir = resolve(import.meta.dirname, "public");
      // the pages are added to the bundle after this runs; their scripts and styles are in it already
      const files = [
        ...PAGES.map((p) => `${p}.html`),
        ...Object.keys(bundle).filter((f) => f.startsWith("assets/") && !f.startsWith("assets/render-")),
        ...readdirSync(publicDir),
      ].sort();
      const hash = createHash("sha256");
      for (const f of Object.keys(bundle).sort()) {
        const out = bundle[f]!;
        hash.update(f).update(out.type === "chunk" ? out.code : out.source);
      }
      for (const f of readdirSync(publicDir).sort()) hash.update(f).update(readFileSync(resolve(publicDir, f)));
      const source = readFileSync(resolve(import.meta.dirname, "sw.js"), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `const VERSION = ${JSON.stringify(hash.digest("hex").slice(0, 12))};\nconst FILES = ${JSON.stringify(files)};\n${source}`,
      });
    },
  };
}

// Pages: the operator console and the output and stage windows it opens.
export default defineConfig({
  base: "./",
  plugins: [react(), offlineCopy(), pageRoutes()],
  server: { proxy: api },
  preview: { proxy: api },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        // the planner: the same window without Live
        plan: resolve(import.meta.dirname, "plan.html"),
        output: resolve(import.meta.dirname, "output.html"),
        stage: resolve(import.meta.dirname, "stage.html"),
        // the choir's songs page (no sign-in)
        songs: resolve(import.meta.dirname, "songs.html"),
        // test-only: tools/e2e/render.mjs compares it with EasyWorship's renders
        render: resolve(import.meta.dirname, "render.html"),
      },
    },
  },
});
