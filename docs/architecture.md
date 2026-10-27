# Architecture

```
packages/core     the data model and EasyWorship importers (no DOM, tested in Node)
apps/web          the operator console and the output window (React, Vite)
apps/desktop      Electron: the web build plus output on the second display
tools/            reverse-engineering scripts (re/) and the end-to-end tests (e2e/)
```

## core

- `model.ts` holds the types:
  - songs (labelled sections);
  - Bible books and verses;
  - themes: a background `Fill`, plus a text box and a caption box as
    fractions of the slide, as in EasyWorship;
  - `SlideContent`: what a slide says;
  - schedule items.
- `ew/` holds the EasyWorship readers:
  - `songs.ts`: `Songs.db` and `SongWords.db` (RTF lyrics → sections);
  - `bible.ts`: `.ewb`;
  - `themes.ts`: `PresentationLayouts.db`;
  - `package.ts`: `.ewpck`, which is a ZIP of all of these plus media.

  The readers take sql.js `Database` objects, so the same code runs in Node
  tests, the browser and Electron.
- `scheduleFile.ts` packs and unpacks the app's schedule files. Unpacking
  validates the file and says what is wrong with it. A file carries copies
  of the songs and themes its items use; when it is opened, the library's
  own copies take precedence.
- `scripture.ts` parses references such as "Jn 3:16-18", "1 Cor 13" and
  "Jude 3".
- `slides.ts` turns an item into slides:
  - songs: one slide per section, with the credit on the first;
  - scripture: one slide per verse, with the reference as the caption;
  - media: the file full screen.

## web

- **Storage of the schedule and settings.** These are kept in
  `localStorage`, not IndexedDB. Chrome aborts IndexedDB writes still in
  flight when a window closes or reloads, which lost the last schedule edit.
  The e2e test caught it.
- **Two pages.** `index.html` is the operator console and `output.html` is
  the audience screen. The operator opens the output window.
- **The operator console** (`src/operator/`):
  - `useOperator.ts` holds all its state and logic;
  - `App.tsx` lays it out;
  - `ui.tsx` has the small shared parts (menu, popover, toast, icon button);
  - `operator.css` starts with the design tokens (colours, sizes, radii) that
    everything else uses.

  The slides' own styles are in `slides.css`, which the output, stage
  display and render-check pages load without the operator's styles. Icons
  are Lucide (ISC licence), bundled.
- **Storage.** Both pages share one IndexedDB database, `presenter`, with
  these stores:
  - `songs`, `themes` and `bibles` (the raw `.ewb` bytes, opened with sql.js
    at start-up);
  - `media` (blobs, keyed by paths like `Videos/x.mp4`).
- **The output window.** It follows the operator over the BroadcastChannel
  `presenter-output`. The operator sends the whole live state on every change:
  slide content, theme and Black/Clear/Logo mode. The output says `hello`
  when it opens so it gets the current state.
  - Media never crosses the channel; the output window loads it from
    IndexedDB itself.
- **Rendering.** `SlideView` draws every slide on a 1920×1080 stage and scales
  it with a CSS transform, so text is auto-fitted once at stage size and wraps
  the same in thumbnails, preview, live and output. Video backgrounds are
  always muted.
- **Transitions.** `TransitionStage` animates only the output and the Live
  view, never thumbnails or Preview.
  - It runs two tracks, background and text. Each holds the current layer
    and at most one leaving layer, animated with the Web Animations API.
  - A slide change under the same background animates only the text, so a
    video background keeps playing (EasyWorship's `LockBackground`).
  - Each track is its own stacking context (`isolation: isolate`). Without
    that, a background layer's z-index covered the whole text track. The e2e
    `textOnTop` check catches that kind of bug: it looks at what is actually
    on top, not just at what is in the DOM.
  - Cube turns two faces about an axis half a slide behind the screen,
    backing off mid-turn. Hex Tile is one `clip-path` of about 140 hexagon
    subpaths, each growing from its own moment. Page Flip turns the old slide
    over about its far edge.
  - The kinds, UIDs and directions come from EasyWorship's shader headers, so
    `transitionFromEw` can read a slide's `TransitionIn` properties as they
    are stored.
- **sql.js under Vite.** The `.wasm` URL is imported with `?url` and passed to
  `locateFile`.

## desktop

`apps/desktop/main.js`:

- It serves `apps/web/dist` from `app://presenter/`, so both windows share one
  origin. Under `file://` they would not reliably share IndexedDB and
  BroadcastChannel.
- It catches the operator's `window.open("output.html")` and places that
  window:
  - full screen on the first non-primary display;
  - in a 960×540 window when there is only one display.

It also opens the stage display on a third display when there is one, and
runs the phone remote:

- `remote.js` is an HTTP server, off until the operator turns it on, guarded
  by a fresh 4-digit PIN.
- It serves `remote.html` and streams the live state to phones as
  server-sent events.
- It takes commands by POST: `next`, `prev`, `black`, `clear`, `logo`, and
  `go` to an item and slide.
- `preload.cjs` gives the operator window `window.presenterDesktop`, which
  turns the remote on and off, publishes state to it and receives its
  commands. The schedule and live state stay in the operator window.
- The web build has no remote, because a browser page can't run a server.

`PRESENTER_TEST`, `PRESENTER_USER_DATA`, `PRESENTER_REMOTE_PORT` and
`PRESENTER_REMOTE_HOST` let the e2e tests run hidden and muted, in a
throwaway profile, with the remote on a free localhost port.

Shells started from VS Code inherit `ELECTRON_RUN_AS_NODE`, which turns
Electron into plain Node; `npm run desktop` unsets it.
