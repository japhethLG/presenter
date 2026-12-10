import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import listen from "@presenter/listen/models.json" with { type: "json" };
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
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
const PAGES = ["index", "office", "listen"];

/** The router's addresses one folder down or more (src/router.tsx): /songs/<song>, /remote/computers, … */
const ROUTED = /^\/(?:plan|sign-in|songs|remote|output|stage)\//;

/**
 * Every address is the one page, index.html (Vite's own fallback serves it, as deploy/Caddyfile
 * and sw.js do on the site); its files, though, are asked for at the address's folder too (a
 * browser's preload scanner reads ./assets/… before the page has set its base): /songs/assets/…
 * is /assets/….
 */
export function routePage(path: string): string | null {
  if (!ROUTED.test(path)) return null;
  const file = /\/((?:assets\/|icon|manifest\.webmanifest)[^/]*)$/.exec(path);
  return file ? `/${file[1]}` : null;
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
 * The remote's files, as remote-files.json: the operator page gives them to
 * Presenter Companion, which serves the remote on the local network
 * (apps/companion/remote.ts), always this build's. They are the page
 * (index.html, marked as the companion's: shared/routing/paths.ts onCompanion),
 * the shell it loads, and the remote's routes' code (src/remote/pages.tsx and
 * what it loads); none of the other pages' routes. The page is named
 * /remote.html: what Presenter Companion serves at "/", since 0.26.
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
      const chunks = Object.values(bundle).filter((o) => o.type === "chunk");
      const entry = chunks.find((o) => o.isEntry && o.name === "main");
      const pages = chunks.find((o) => o.facadeModuleId?.endsWith("/src/remote/pages.tsx"));
      if (!entry || !pages)
        throw new Error("remote-files: the shell or the remote's routes not found");
      // what a chunk loads: other chunks (`lazy`: the ones it loads later too), styles, assets (fonts)
      const seen = new Set<string>();
      const walk = (name: string, lazy: boolean) => {
        if (seen.has(name)) return;
        seen.add(name);
        const o = bundle[name];
        if (o?.type !== "chunk") return;
        for (const i of [...o.imports, ...(lazy ? o.dynamicImports : [])]) walk(i, lazy);
        for (const c of o.viteMetadata?.importedCss ?? []) walk(c, lazy);
        for (const a of o.viteMetadata?.importedAssets ?? []) walk(a, lazy);
      };
      // the shell, without the other pages it could load; the remote's routes, with all they do
      walk(entry.fileName, false);
      walk(pages.fileName, true);
      // what its styles refer to (fonts): every asset a style of it names
      for (const name of [...seen]) {
        const o = bundle[name];
        if (o?.type === "asset" && name.endsWith(".css"))
          for (const a of Object.keys(bundle))
            if (String(o.source).includes(a.split("/").pop()!)) seen.add(a);
      }
      const files = [
        { path: "/remote.html", from: "/index.html", type: types.html },
        // the page's icon (index.html links it)
        { path: "/icon.svg", type: types.svg },
        ...[...seen].sort().map((path) => ({
          path: `/${path}`,
          type: types[path.split(".").pop()!] ?? "application/octet-stream",
        })),
      ];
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
    // once the build is written: the files as they are (a chunk of styles alone, say, has no
    // script by then, and a file listed but missing stops the offline copy from installing)
    writeBundle(options, bundle) {
      const publicDir = resolve(import.meta.dirname, "public");
      const files = [
        ...PAGES.map((p) => `${p}.html`),
        "remote-files.json",
        // every built file (the render check's too: a chunk or stylesheet may be shared with it)
        ...Object.keys(bundle).filter((f) => f.startsWith("assets/") || f.startsWith("office/")),
        ...readdirSync(publicDir),
      ].sort();
      const dir = options.dir ?? resolve(import.meta.dirname, "dist");
      const missing = files.filter((f) => !existsSync(resolve(dir, f)));
      if (missing.length) throw new Error(`offline-copy: not in the build: ${missing.join(", ")}`);
      const hash = createHash("sha256");
      for (const f of Object.keys(bundle).sort()) {
        const out = bundle[f]!;
        hash.update(f).update(out.type === "chunk" ? out.code : out.source);
      }
      for (const f of readdirSync(publicDir).sort())
        hash.update(f).update(readFileSync(resolve(publicDir, f)));
      const source = readFileSync(resolve(import.meta.dirname, "sw.js"), "utf8");
      writeFileSync(
        resolve(dir, "sw.js"),
        `const VERSION = ${JSON.stringify(hash.digest("hex").slice(0, 12))};\nconst FILES = ${JSON.stringify(files)};\nconst OFFICE = ${JSON.stringify(office.version)};\n${source}`,
      );
    },
  };
}

// The pages: the site's one page (every address: src/router.tsx), and the frames the operator window
// keeps hidden, documents of their own.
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
        // LibreOffice, in a hidden frame of the operator window
        office: resolve(import.meta.dirname, "office.html"),
        // listening for verses, in a hidden frame of the operator window
        listen: resolve(import.meta.dirname, "listen.html"),
        // test-only: tools/e2e/render.mjs compares it with EasyWorship's renders
        render: resolve(import.meta.dirname, "render.html"),
      },
    },
  },
});
