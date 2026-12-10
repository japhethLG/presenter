# Refactor plan: project structure

Status: done (2026-11-04 to 05), on the branches `refactor/foundations` and
`refactor/web`. You chose all six phases, plus a full Tailwind migration with
a component library, conventional formatting, and the UI looking exactly as
before.

## What was done

| Phase | Result |
|---|---|
| 1. Checks | The whole repo is formatted at 100 columns, in one commit listed in `.git-blame-ignore-revs`. Biome's linter is on, with each exception explained in `biome.jsonc`. Every package is strict TypeScript, checked by `npm run typecheck`. All packages share one version, set with `npm run set-version`. |
| 2. Shared packages | `@presenter/protocol` holds the store names and the remote's messages. `@presenter/listen` holds speech decoding and the model catalogue. `@presenter/electron-common` holds housekeeping and updates. The companion no longer reaches into `apps/web`, and the desktop app no longer symlinks files. The Electron apps are bundled when packaged, and the server is bundled for deploy, so there are no hand-kept file lists. |
| 3. Server | Modules under `apps/server/src`, with a route table, typed queries and typed tests. |
| 4. Web app | `shared/` (data, platform, slides, ui, styles) and feature folders under `operator/`. `useOperator` (2,400 lines) is now 21 hooks behind `useOperatorContext()`. |
| 5. Styles | Tailwind 4, on the design system's own tokens, with a component library in `shared/ui` (docs/styling.md). No hand-written component CSS is left. |
| 6. Tests and tools | The web e2e is split into 24 files by area (`--to`, `--only`, `E2E_LIST`). `tools/release/` and `tools/dev/` replace the loose scripts. Temporary files are cleaned up after every run and deploy. |

How "looks exactly as before" was checked:
- `tools/e2e/look.mjs` recorded every element's computed style through the
  web and layout e2e: about 1,000 snapshots, each as it is, with every element
  hovered, and with every element focused.
- The recording was made twice on 0.26.5 (before) and once after, and the
  three were compared with `tools/e2e/look-compare.mjs`.
- The forced hover and focus passes show no differences.
- What remains in the normal pass is timing, where the baseline caught a
  moment of a change: a transition or animation midway, a ResizeObserver not
  yet run, a list still loading. Each kind was traced to its cause.

Found and fixed along the way:
- **Listening:** stopping, then "Load and test" or "Check this computer"
  within 5 s, lost the connection to the companion ("the companion went
  away").
- **Deploys:** each one left about 5 GB in `$TMPDIR`.

## The short version

The project is already set up the way most production codebases are: npm
workspaces, `apps/` and `packages/`, a core package with no DOM that's tested
in Node, and broad e2e coverage. What makes it feel messy is mostly what grew
inside that layout:

- the apps reach into each other's folders;
- the same contracts and code are written two or three times;
- a few files hold far too much (a hook, a stylesheet, the server, the web
  e2e);
- packaging and deploy use hand-kept lists of files;
- the plain-JS apps have no type or lint checks.

The plan fixes those things in six phases. Each phase changes no behaviour and
ships on its own.

## What's wrong, with evidence

| # | Finding | Evidence |
|---|---|---|
| 1 | **Apps reach into other apps' folders** | `apps/companion/listen-worker.ts` imports `../web/src/listen/speech.ts` and `transducer.ts`. `apps/companion/listen.ts` reads `../web/listen.json`. `tools/release/package-desktop.mjs` copies those into `listen-src/` so the packaged app still finds them. `apps/desktop/main.ts` loads `../web/dist/`. |
| 2 | **Contracts are defined more than once** | The list of synced stores appears in `apps/server/server.js` (`STORES`) and again in `apps/web/src/store.ts` (`SMALL` and its types). The remote's messages are typed in `apps/web/src/remote/protocol.ts`, but `apps/companion/remote.ts` and `apps/server/remote-relay.js` handle them untyped, with their own string literals (`"name"`, `"lan"`, …). |
| 3 | **Electron code is duplicated** | `housekeeping.ts` is identical in `apps/desktop` and `apps/companion`. The two `updates.ts` files differ in about 38 lines (names and paths). |
| 4 | **Packaging and deploy use hand-kept file lists** | `tools/release/deploy.sh` copies `server.js`, `remote-relay.js`, `ai-helper.mjs` and `package.json` by name. `tools/release/package-desktop.mjs` lists each companion file. A new file silently goes missing from a release unless someone remembers to add it to the list; this has happened before. |
| 5 | **The operator window's state is one hook** | `apps/web/src/operator/useOperator.ts` is 1,921 lines and returns about 300 values. `App.tsx` (1,348 lines, 15 components) uses `op.` 226 times, and `op` is passed as a prop in 26 places. Every feature (library, schedule, Live, decks, media, alerts, output windows) lives in the same closure. |
| 6 | **Other big files** | `Library.tsx` has 1,213 lines and 10 components. `Remote.tsx` has 905 lines and 15. `useRemoteHost.ts` has 603 lines. `server.js` has 932 lines: one `if` chain routes every request, and accounts, sync, AI prompts and schemas, link fetching and oEmbed are all in the same file. |
| 7 | **Styles: one huge file, tokens copied three times** | There are 4,624 lines of CSS, 3,385 of them in `operator/operator.css`. Its 40-odd sections cover every feature. `operator.css`, `remote/remote.css` and `songs/songs.css` each define the same colour tokens in their own `:root` block (`--accent: #3d8bfd`, `--warn: #e8a33d`, …), so a colour change has to be made in three places. |
| 8 | **The JS apps aren't checked** | `npm run typecheck` covers only `packages/core` and `apps/web`. The server, desktop and companion (about 4,000 lines of JS) are never type-checked. The Biome linter is turned off (`"linter": { "enabled": false }`). |
| 9 | **The web e2e is one file** | `tools/e2e/web.mjs` has 4,275 lines in one file. A failure is hard to locate, and a single scenario can't be run on its own. |
| 10 | **Two version numbers to keep in step** | The release version is written in both `apps/desktop/package.json` and `apps/companion/package.json`. `web`, `server` and `core` are still at `0.1.0`. |
| 11 | **`web/src` has a flat root and a flat `operator/`** | `web/src` has 15 files at its root; most are shared by several pages, but some only by one. `operator/` holds 33 files in one folder, from components to hooks to helpers. |

### What's fine and stays

- `packages/core`: the domain model and importers, with no DOM and tested on
  its own. It is the best-structured part of the repo.
- Workspaces with `apps/*` and `packages/*`.
- Vite's multi-page build: the nine HTML entries at `apps/web/` are how Vite
  does multi-page apps, and moving them would change the built paths.
- React with no state library. Nothing found here needs Redux or Zustand.
  Context plus hooks split by domain is enough.
- The e2e approach: real browsers and real packaged apps.

## Current and target dependencies

Now: the apps reach into each other, and code and contracts are copied.

```mermaid
flowchart LR
  subgraph apps
    web[apps/web]
    desktop[apps/desktop]
    companion[apps/companion]
    server[apps/server]
  end
  core[packages/core]
  web --> core
  companion -. "imports ../web/src/listen/*.ts" .-> web
  companion -. "reads ../web/listen.json" .-> web
  desktop -. "loads ../web/dist" .-> web
  desktop == "housekeeping.ts, updates.ts copied" ==> companion
  web -. "STORES list, remote messages: written twice" .- server
  web -. "remote messages, untyped" .- companion
```

Target: shared code lives in packages, and apps depend only on packages (plus
the web build output, which is a build artifact).

```mermaid
flowchart LR
  subgraph apps
    web[apps/web]
    desktop[apps/desktop]
    companion[apps/companion]
    server[apps/server]
  end
  subgraph packages
    core[core: model, importers]
    protocol[protocol: stores, remote + listen messages]
    listen[listen: speech, transducer, model catalogue]
    electron[electron-common: housekeeping, updates]
  end
  web --> core
  web --> protocol
  web --> listen
  server --> protocol
  companion --> protocol
  companion --> listen
  companion --> electron
  desktop --> electron
  desktop -- "packaged with" --> webdist[(web build)]
```

## Target layout

```
apps/
  web/
    index.html … remote.html     (unchanged)
    src/
      shared/
        data/        store.ts, sync.ts, documents.ts
        platform/    platform.ts, companion.ts, screens.ts, offline.ts
        slides/      SlideView, TransitionStage, FillScreen, Embed, Alerts, MediaPlayback, slides.css
        ui/          IconButton, Menu, Popover, Toast, Empty (from operator/ui.tsx)
        styles/      the global stylesheet: Tailwind theme, base styles (Phase 5)
      operator/
        main.tsx, App.tsx          (layout only)
        state/       OperatorProvider + one hook per domain
        layout/  library/  schedule/  live/  editors/  documents/
        listening/  remote/  settings/  history/  alerts/
      remote/  output/  stage/  songs/  planner/  render/
      office/  listen/             (the hidden frames)
  server/
    server.js                      (start-up only)
    src/  db.js, auth.js, routes/{account,sync,files,ai,links,remote}.js, ai/prompts.js
  desktop/  companion/             (their own code only)
packages/
  core/  protocol/  listen/  electron-common/
tools/
  release/   package-desktop.mjs, deploy.sh, icons.mjs, build-capture.sh
  dev/       office-files, listen-files, listen-key, listen, sound
  re/  library/
  e2e/       lib.mjs + web.mjs (web/setup.mjs, web/<area>.mjs), desktop, companion, update, layout, render, windows/
```

## Rules for every phase

- **Behaviour stays the same.** Each phase moves and splits code without
  changing what the app does. Every phase must pass the full suite before
  merge: typecheck, unit tests, web e2e (69), layout and render, packaged
  desktop (13), companion (6) and update (2). After deploy, the live e2e must
  pass too.
- **Stored and wire names stay the same:**
  - store names, doc ids and localStorage keys (`presenter.*`);
  - `PROTOCOL` and the message `t` values;
  - the `api/*` routes, the update URL and the `download/latest.json`
    location;
  - the packaged apps' bundle ids and folder layout.
  
  Installed copies update themselves from the site, so a renamed path would
  strand them.
- **Hard-coded paths get checked in every phase that moves files:**
  - `tools/release/deploy.sh` and `tools/release/package-desktop.mjs`;
  - `deploy/Caddyfile`;
  - `apps/web/vite.config.ts`: its inputs, `routePage` and the plugins that
    copy files;
  - `sw.js`'s file list;
  - `apps/desktop/main.ts` (`../web/dist`);
  - the e2e's file paths.
- **One branch per phase**, merged and deployed once it's green, as with
  features.
- **Docs move with the code:** `docs/architecture.md` is updated in the same
  phase.

## Phases

Phases are ordered from least risky to most. Sizes are rough.

### Phase 1: safety net (`refactor/checks`, small)

This phase comes first so that every later move is checked.

1. Add a shared `tsconfig.base.json`. Type-check `apps/server`,
   `apps/desktop` and `apps/companion` with `checkJs` (JSDoc types where
   needed), and add them to `npm run typecheck`.
2. Turn on Biome's linter with the recommended rules. Fix what it finds, or
   turn off rules that don't fit, each with a one-line reason in
   `biome.json`.
3. Keep the release version in one place: the root `package.json` `version`.
   `package-desktop.mjs` writes it into both apps, and the other packages
   drop their unused `0.1.0`.

### Phase 2: shared packages (`refactor/packages`, medium)

This phase fixes findings 1–4.

1. **`packages/protocol`:**
   - the store names, with `STORES` and `SMALL` derived from one list;
   - the remote's message types, moved from `web/src/remote/protocol.ts`;
   - the listening frame's request and reply types.
   
   The web app, the server's relay and the companion's relay all import it.
2. **`packages/listen`:** `speech.ts`, `transducer.ts` and the model
   catalogue (`listen.json`). The web worker and the companion's
   listen-worker import it, so the `../web/src/listen` reach-in and the
   `listen-src` copy go away.
3. **`packages/electron-common`:** `housekeeping.ts`, and one `updates.ts`
   that takes the app's name and paths as arguments.
4. **No more hand lists:**
   - The server is bundled into one `dist/server.js` (Vite 8 runs on
     Rolldown, which is already installed), and `deploy.sh` copies that
     output. `ai-helper.mjs` stays separate, because it runs on the host.
   - `package-desktop.mjs` copies whole folders, or the bundled output, not
     files by name.

To check first in this phase: Node strips TypeScript types only outside
`node_modules`. A shared `.ts` package must therefore reach the packaged apps
either bundled or copied to a plain folder, the way `listen-src` works now. A
short spike decides between bundling the Electron main processes and
copying.

### Phase 3: split the server (`refactor/server`, medium)

1. Move the code into `server/src/` by concern:
   - `db.js` for the schema and queries;
   - `auth.js` for passwords, tokens and users;
   - `routes/` for account, sync (`changes`, `docs`), files, AI, links and
     remote;
   - `ai/` for the prompts, schemas and `checkedPlan`;
   - `fetch.js` for the public fetch and oEmbed.
2. Replace the `if` chain with a small route table (method + path → handler).
   This stays on `node:http` with no framework: the server is small and
   self-contained, which suits it.
3. `server.test.js` moves to match. Its existing 466 lines of tests are the
   check.

### Phase 4: web app folders and operator state (`refactor/web`, large)

The phase is done in two steps, each passing the e2e before the next starts.

1. **Folders only, with no code changes:**
   - The shared files go under `shared/`.
   - `operator/` gets feature folders.
   - `ui.tsx`, `Library.tsx`, `App.tsx` and `Remote.tsx` are split into one
     file per component group, in their feature's folder.
   
   The only edits are the import paths.
2. **Split `useOperator`:**
   - One hook per domain: `useLibrary`, `useSchedule`, `useLive` (Preview,
     Live, Live's tabs, output windows), `useDecks` (presentations,
     LibreOffice drawing), `useMedia` and `useAlerts`.
   - They are composed in an `OperatorProvider`, and components call
     `useOperatorContext()` (React context) instead of receiving `op` as a prop.
   - The cross-domain flows move to `state/actions.ts`, so each one has a
     single home. An example is a song going Live, which touches the library,
     Live and the output bus.
   
   The planner (`plan.html`) keeps working because it mounts the same
   provider without Live.

### Phase 5: styles (`refactor/styles`, medium)

1. Move the colour and spacing tokens into `shared/styles/tokens.css`.
   `operator.css`, `remote.css` and `songs.css` import it and stop defining
   their own copies. The light theme lives there too.
2. Split `operator.css` by feature, with each part beside its components
   (`library/library.css`, `schedule/schedule.css`, …). The class names stay
   as they are, so the 66 e2e locators that use CSS classes keep working.
3. Delete unused rules. The layout e2e and the screenshots are the check.

### Phase 6: tests and tools (`refactor/tests`, medium)

1. Split `tools/e2e/web.mjs` into files by area under `tools/e2e/web/`:
   `setup.mjs` (the servers, Chrome, the helpers and the shared state) and one
   file per group of scenarios (`library.mjs`, `live.mjs`, `media.mjs`, …),
   sharing `lib.mjs`. `web.mjs` runs them in order. The scenarios build on
   each other, so a single one can't run on its own: `--to <group>` runs the
   groups up to that one, and `--only` runs the few groups that use nothing
   the others leave. `E2E_LIST=1` prints the titles without starting anything.
2. Group the tools as shown in the layout above: `release/` and `dev/`, next
   to `re/`, `library/` and `e2e/`. Update the `package.json` scripts, the
   docs and the memory notes that name these paths.

## Tailwind and the component library (decided)

**lucide-react isn't why the project doesn't use Tailwind.** Lucide is a set of
icon components that draw SVG, and it works with any styling. The project used
hand-written CSS only because the UI was written that way from the start.

You decided on a full migration with a proper component library, with the UI
looking exactly as it does today. How it's done:

- **Tailwind 4 through `@tailwindcss/vite`.** The theme is the design system's
  own tokens, and Tailwind's default theme is reset.
  - The root font size is 13px, so Tailwind's rem-based defaults
    (spacing, radii) would come out wrong. Every token is in px.
  - The tokens are:
    - colours: surfaces, borders, text, accent, live, warn, ok;
    - a 4px spacing step;
    - radii, type sizes, shadow and easing.
  - The light theme and the songs page's palette override the colour tokens
    under `:root[data-theme="light"]` and the songs page's root.
- **Kept as CSS:** a single global stylesheet for the things that aren't a
  component's own:
  - `@theme`;
  - base element styles;
  - `@font-face`, keyframes and scrollbars;
  - the styles for DOM the app doesn't render itself (pdf.js, LibreOffice
    frames).
- **The component library lives in `apps/web/src/shared/ui/`:**
  - Button, IconButton, Field/Input, Select, Checkbox/Switch, Menu, Popover,
    Dialog, Toast, Tabs, Badge/Chip, Card, Panel, Empty and Kbd, along with
    the slide components.
  - Variants use `class-variance-authority`, and classes are merged with
    `cn()` (`clsx` + `tailwind-merge`).
  - Each component renders the same element as today, so the DOM doesn't
    change.
- **Stable hooks:** elements that the tests or the code need to find get a
  `data-slot="…"` name (the convention of Tailwind component libraries).
  The e2e locators that used CSS classes move to these or to roles.
- **Proof that nothing changed:**
  - `tools/e2e/look.mjs` records every element's computed style, and its
    `::before`/`::after`, at each screenshot and before each click of the web
    and layout e2e. It records them as they are, with every element hovered,
    and with every element focused.
  - `tools/e2e/look-compare.mjs` compares a run against two baseline runs
    recorded on main before any change. Whatever differs between those two
    baseline runs is noise, such as clocks.
  - The migration is done when the comparison shows no differences.

## Formatting and conventions

- Biome formats at 100 columns. The whole repo was reformatted once, and that
  commit is listed in `.git-blame-ignore-revs`.
- Biome's linter is on, with the recommended rules. The exceptions are in
  `biome.json`:
  - Non-null assertions are allowed: `noUncheckedIndexedAccess` is on, and `!`
    marks an index that has been checked.
  - The e2e reads `innerText`, because the tests read what a person sees.
  - Hook dependencies are checked by hand until Phase 4 splits
    `useOperator`.
  - The accessibility rules that would change elements (a `div` with a click
    handler that should be a `button`) are deferred. Fixing them changes the
    UI, which this refactor doesn't.
- TypeScript is everywhere except the e2e scripts:
  - `tsconfig.base.json` is strict, with `noUncheckedIndexedAccess` and
    `erasableSyntaxOnly`.
  - Node and Electron run the `.ts` files directly, so only erasable syntax is
    allowed (no enums, no parameter properties).
