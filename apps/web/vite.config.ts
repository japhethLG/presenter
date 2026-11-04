import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import listen from "@ewport/listen/models.json" with { type: "json" };
import office from "./office.json" with { type: "json" };

// The sync server (apps/server) runs beside the dev and preview servers.
// (WebSockets too: the remote's online relay, apps/server/src/remote-relay.ts)
const api = {
  "/api": { target: `http://127.0.0.1:${process.env.PRESENTER_API_PORT ?? 8790}`, ws: true },
};

/**
 * Writes sw.js, the offline copy (sw.js beside this file), with the list of
 * this build's files and a version that changes whenever any of them does.
 */
const PAGES = ["index", "plan", "output", "stage", "songs", "office", "listen", "remote"];

/** The pages people open by address: /plan, /songs, /songs/<song> (deploy/Caddyfile does the same on the site). */
export function routePage(path: string): string | null {
  // the pages' files asked for one folder down (a preload scanner reads ./assets/… before the page sets its base)
  const nested = /^\/(?:songs|plan|remote)\/((?:assets\/|icon|manifest\.webmanifest).*)$/.exec(
    path,
  );
  if (nested) return `/${nested[1]}`;
  if (/^\/plan\/?$/.test(path)) return "/plan.html";
  // the remote, online (docs/remote.md)
  if (/^\/remote\/?$/.test(path)) return "/remote.html";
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

/**
 * LibreOffice for the browser (src/office/main.ts): its frame gets the header
 * that isolates it, zetajs's scripts and the frame's worker script go into the
 * build under office/, and the dev and test servers serve LibreOffice itself
 * (office/<version>/soffice.*) from .cache/office (tools/dev/office-files.mjs). The
 * site serves those files from beside the build (tools/release/deploy.sh).
 */
export const OFFICE_ISOLATION = "isolate-and-credentialless";
function officeFiles(): Plugin {
  const zetajs = dirname(createRequire(import.meta.url).resolve("zetajs/zeta.js"));
  const scripts: Record<string, string> = {
    "office/zeta.js": resolve(zetajs, "zeta.js"),
    "office/zetaHelper.js": resolve(zetajs, "zetaHelper.js"),
    "office/LICENSE-zetajs.txt": resolve(zetajs, "../LICENSE"),
    "office/thread.js": resolve(import.meta.dirname, "src/office/thread.js"),
  };
  const binaries = resolve(import.meta.dirname, "../../.cache/office", office.version);
  const types: Record<string, string> = {
    js: "text/javascript",
    wasm: "application/wasm",
    metadata: "application/json",
    txt: "text/plain",
  };
  const serve = (
    req: { url?: string; headers: Record<string, string | string[] | undefined> },
    res: import("node:http").ServerResponse,
    next: () => void,
  ) => {
    const path = (req.url ?? "").split("?")[0]!.replace(/^\//, "");
    if (path === "office.html") res.setHeader("Document-Isolation-Policy", OFFICE_ISOLATION);
    const own = `office/${office.version}/`;
    let file =
      scripts[path] ??
      (path.startsWith(own) && /^soffice\.[\w.]+$/.test(path.slice(own.length))
        ? resolve(binaries, path.slice(own.length))
        : undefined);
    if (!file) return next();
    if (!existsSync(file)) {
      res.statusCode = 404;
      return res.end("LibreOffice's files aren't here yet: run node tools/dev/office-files.mjs");
    }
    res.setHeader("Content-Type", types[file.split(".").pop()!] ?? "application/octet-stream");
    if (String(req.headers["accept-encoding"] ?? "").includes("br") && existsSync(`${file}.br`)) {
      file += ".br";
      res.setHeader("Content-Encoding", "br");
    }
    res.setHeader("Content-Length", statSync(file).size);
    createReadStream(file).pipe(res);
  };
  let building = false;
  return {
    name: "office-files",
    configResolved: (config) => {
      building = config.command === "build";
    },
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
    buildStart() {
      if (building)
        for (const [fileName, from] of Object.entries(scripts))
          this.emitFile({ type: "asset", fileName, source: readFileSync(from) });
    },
  };
}

/**
 * Listening for verses: the dev and test servers serve the speech models
 * (listen/<version>/*), for Presenter Companion to download, from .cache/listen
 * (tools/dev/listen-files.mjs). The site serves them from beside the build
 * (tools/release/deploy.sh).
 */
function listenFiles(): Plugin {
  const serve = (
    req: { url?: string },
    res: import("node:http").ServerResponse,
    next: () => void,
  ) => {
    const path = decodeURIComponent((req.url ?? "").split("?")[0]!.replace(/^\//, ""));
    // only the catalog's files, by name
    const model = listen.models.find((m) => path.startsWith(`listen/${m.folder}/`));
    const name = model ? path.slice(`listen/${model.folder}/`.length) : "";
    if (!model || !(name in model.files)) return next();
    const file = resolve(import.meta.dirname, "../../.cache/listen", model.folder, name);
    if (!existsSync(file)) {
      res.statusCode = 404;
      return res.end(
        `The speech model isn't here yet: run node tools/dev/listen-files.mjs ${model.id}`,
      );
    }
    res.setHeader(
      "Content-Type",
      name.endsWith(".txt")
        ? "text/plain; charset=utf-8"
        : name.endsWith(".json")
          ? "application/json"
          : "application/octet-stream",
    );
    res.setHeader("Content-Length", statSync(file).size);
    createReadStream(file).pipe(res);
  };
  return {
    name: "listen-files",
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
  };
}

/**
 * The remote's files (remote.html and what it loads), as remote-files.json:
 * the operator page gives them to Presenter Companion, which serves the remote
 * on the local network (apps/companion/remote.js), always this build's.
 */
function remoteFiles(): Plugin {
  const types: Record<string, string> = {
    html: "text/html; charset=utf-8",
    js: "text/javascript",
    css: "text/css",
    woff2: "font/woff2",
    woff: "font/woff",
    svg: "image/svg+xml",
    png: "image/png",
    json: "application/json",
  };
  return {
    name: "remote-files",
    apply: "build",
    generateBundle(_, bundle) {
      const entry = Object.values(bundle).find(
        (o) => o.type === "chunk" && o.isEntry && o.name === "remote",
      );
      if (entry?.type !== "chunk") return;
      // the entry and all it loads: chunks, their styles and their assets (fonts)
      const seen = new Set<string>();
      const walk = (name: string) => {
        if (seen.has(name)) return;
        seen.add(name);
        const o = bundle[name];
        if (o?.type !== "chunk") return;
        for (const i of [...o.imports, ...o.dynamicImports]) walk(i);
        for (const c of o.viteMetadata?.importedCss ?? []) walk(c);
        for (const a of o.viteMetadata?.importedAssets ?? []) walk(a);
      };
      walk(entry.fileName);
      // what its styles refer to (fonts): every asset a style of it names
      for (const name of [...seen]) {
        const o = bundle[name];
        if (o?.type === "asset" && name.endsWith(".css"))
          for (const a of Object.keys(bundle))
            if (String(o.source).includes(a.split("/").pop()!)) seen.add(a);
      }
      const files = ["remote.html", ...[...seen].sort()].map((path) => ({
        path: `/${path}`,
        type: types[path.split(".").pop()!] ?? "application/octet-stream",
      }));
      const hash = createHash("sha256");
      for (const f of seen) {
        const o = bundle[f]!;
        hash.update(f).update(o.type === "chunk" ? o.code : o.source);
      }
      this.emitFile({
        type: "asset",
        fileName: "remote-files.json",
        source: JSON.stringify({ version: hash.digest("hex").slice(0, 12), files }),
      });
    },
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
        "remote-files.json",
        ...Object.keys(bundle).filter(
          (f) =>
            (f.startsWith("assets/") && !f.startsWith("assets/render-")) || f.startsWith("office/"),
        ),
        ...readdirSync(publicDir),
      ].sort();
      const hash = createHash("sha256");
      for (const f of Object.keys(bundle).sort()) {
        const out = bundle[f]!;
        hash.update(f).update(out.type === "chunk" ? out.code : out.source);
      }
      for (const f of readdirSync(publicDir).sort())
        hash.update(f).update(readFileSync(resolve(publicDir, f)));
      const source = readFileSync(resolve(import.meta.dirname, "sw.js"), "utf8");
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `const VERSION = ${JSON.stringify(hash.digest("hex").slice(0, 12))};\nconst FILES = ${JSON.stringify(files)};\nconst OFFICE = ${JSON.stringify(office.version)};\n${source}`,
      });
    },
  };
}

// Pages: the operator console and the output and stage windows it opens.
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    officeFiles(),
    listenFiles(),
    remoteFiles(),
    offlineCopy(),
    pageRoutes(),
  ],
  worker: { format: "es" },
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
        // LibreOffice, in a hidden frame of the operator window
        office: resolve(import.meta.dirname, "office.html"),
        // listening for verses, in a hidden frame of the operator window
        listen: resolve(import.meta.dirname, "listen.html"),
        // the remote, as Presenter Companion serves it on the local network (docs/remote.md)
        remote: resolve(import.meta.dirname, "remote.html"),
        // test-only: tools/e2e/render.mjs compares it with EasyWorship's renders
        render: resolve(import.meta.dirname, "render.html"),
      },
    },
  },
});
