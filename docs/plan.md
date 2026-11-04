# Plan

A worship presentation app with EasyWorship 8's core features, in the browser
and as an Electron desktop app. Started 27 October 2026.

## Decisions (27 October 2026)

- **A clean reimplementation.** EasyWorship is studied from the outside:
  - its data files (the formats are in [formats.md](formats.md));
  - its unit and handler names (the features are in [features.md](features.md));
  - its shader parameter headers;
  - later, the running app.

  No EasyWorship code, shaders, artwork or bundled content (Bibles, demo
  songs, media) is copied or shipped. The DMG and everything extracted from
  it stay in the git-ignored `reference/`.
- **Imports EasyWorship data.** Users can bring their existing EW profile:
  - songs from `Songs.db` and `SongWords.db`;
  - Bibles in `.ewb` format;
  - themes from `PresentationLayouts.db`;
  - media;
  - later, schedules and `.ewpck` packages.

  This is what makes the port useful to EasyWorship users.
- **One codebase, two targets.** TypeScript throughout:
  - A shared `core` (data model, importers, slide layout).
  - A web UI built with Vite.
  - An Electron shell that loads the same UI and adds:
    - real files;
    - a fullscreen output window on each chosen display;
    - storage in a profile folder.

  In the browser:
  - output goes to a second window, driven over `BroadcastChannel`;
  - the Window Management API places that window fullscreen on a chosen
    display in Chromium;
  - data lives in IndexedDB.
- **Reads SQLite in both targets with sql.js** (SQLite compiled to
  WebAssembly), so the EW importers are the same code in the browser and in
  Electron.
- **Proposed and in use until the user says otherwise:**
  - React for the UI.
  - "Presenter" as the working title. The product needs a name that does not
    use "EasyWorship", which is a trademark.
  - The phase order below.

## Decisions (28 October 2026)

- **The library lives on a server, under accounts.** This replaces "data
  lives in IndexedDB" and "storage in a profile folder" above.
  - `apps/server` keeps each account's records and files. There is no
    sign-up: accounts are made on the server.
  - The web version needs an account. It keeps a copy in the browser and
    works from it, so the output never waits on the network.
  - The desktop app keeps its own library and syncs it once signed in.
  - Settings shared by an account (the logo, the default themes, the
    transition) sync. Settings of one computer (screens, appearance) don't.
- **The web version is deployed** on clawd at `/presenter/`
  (`tools/release/deploy.sh`).

## Phases

0. **Reverse engineering and tooling.** Done 27 October.
   - rea is installed and registered with Claude Code.
   - `tools/re/` holds the extractor and the decoders.
   - [formats.md](formats.md) and [features.md](features.md) are written.
1. **Core model and EW import.** Started 27 October in `packages/core`.
   - Done: songs, Bibles, theme backgrounds and text boxes, and passage
     parsing, with 34 tests.
   - Left: media and full text styles.
   - The data model: song, slide, element, theme, Bible, media item and
     schedule.
   - Readers for:
     - songs, with the lyrics RTF split into labelled slides;
     - `.ewb` Bibles, including verse lookup and reference parsing
       ("Jn 3:16-18");
     - themes, gradients, colours and text styles;
     - media.
   - Tests run against `reference/extract/` when it is present.
   **27 October:** the first slice of phases 2 and 3 works end to end in the
   browser and in Electron:
   - import an `.ewpck` package and `.ewb` Bibles;
   - song search (titles, then lyrics) and scripture by typed reference;
   - a schedule;
   - preview and live with thumbnails;
   - the output window;
   - Black, Clear and Logo;
   - arrow keys and space.

   `npm run check` tests it end to end in Chrome and Electron.

   Since then, also done:
   - importing a whole EasyWorship profile folder;
   - the song editor: new, edit and delete, with lyrics as labelled text.
     Edits survive a re-import;
   - transitions: None, Blend, Push, Cover, Reveal, Wipe, Iris and Drop,
     with EasyWorship's direction sets and a duration. Black, Clear and Logo
     fade.

   - the render check against EasyWorship's own renders, and the text
     defaults it led to: font, size, wrapping, margins, outline and credit;
   - schedule files (`*.schedule.json`) carrying the songs and themes they
     use;
   - drag and drop: reorder the schedule, drag songs or media into it, and
     drop a theme on an item.

   - the theme editor: background (colour, gradient, picture, video),
     text position with presets, alignment, font, colour, size, outline,
     shadow and the credit strip. New, Edit, Copy and Delete. Edited themes
     survive a re-import.

   - presentations from EasyWorship packages and profiles: each slide's own
     text boxes (with their backgrounds), pictures and background, its own
     transition in, and auto-advance, looping when the presentation loops.

   - alerts on the output (a message band, a nursery number, shown over
     Black too) and a stage display: the live and next slide, a clock, the
     audience screen's state, and messages for the stage only;
   - an installable Mac app (`npm run release`: an ad-hoc-signed
     `Presenter.app` in a `.dmg`), tested end to end as packaged.

   - Cube, Hex Tile and Page Flip, so all of EasyWorship's ten transitions
     are present;
   - the phone remote (desktop app): a PIN-guarded page on the local
     network with slide control, Black/Clear/Logo and the schedule.

   - opening EasyWorship schedule files (`.ewsx`): songs as songs, the rest
     as slides and media. This agrees with the binary and with OpenLP's
     importer, and is still to be tried on a schedule EasyWorship has saved.

   **28 October:**
   - the sync server and accounts, saved schedules, collections and tags, a
     light theme, and the choice of screen for the output and stage display;
   - PowerPoint (`.pptx`) import, Windows and Intel Mac builds;
   - free Bibles in Zefania XML, and `tools/library/add-to-account.mjs` to
     add public-domain hymns and Bibles to an account;
   - account settings (password, signing out other computers), adding
     pictures and videos, picking a theme's background picture or video from
     thumbnails or the computer, a Logo setting, and deleting songs (several
     at once), presentations, Bibles, media and themes. Desktop 0.2.2.
   - the roadmap ([roadmap.md](roadmap.md), items 0 to 8), each on its own
     branch, merged and deployed: older versions tolerate newer content
     (desktop 0.2.3), the web version offline, History, links on songs, Word
     and PDF import, the public songs page, the planner, videos and pages from
     other sites, and AI plans from a sermon;
   - then, from the user's notes: addresses for the pages (`/plan`, `/songs`,
     `/songs/<song>`); the songs page made public with every song, adding and
     editing songs there; CCLI taken out; History moved under the schedule,
     recording the slides shown, one entry per showing, with delete, clear
     and date filters.
2. **Renderer and output.**
   - Renders a slide from its elements, with positions as fractions of the
     slide:
     - text with auto-fit;
     - colour, gradient, image and video backgrounds;
     - shadows and outlines.
   - The output window, plus Black, Clear and Logo.
   - The same renderer draws thumbnails, preview and live.
3. **Operator UI.** The first usable release.
   - Libraries with search: songs, scripture by typed reference, media,
     themes.
   - The schedule.
   - Preview and Live.
   - Keyboard control: arrows, space, slide labels such as V1 and C.
   - Default themes for each kind of item.
4. **Editors and transitions.**
   - The song editor: lyrics text with labels.
   - The theme and slide editor: elements, the inspector, undo.
   - Transitions in WebGL, following the parameter table in
     [formats.md](formats.md#transitions).
5. **Desktop and files.**
   - Electron builds for macOS and Windows.
   - Choosing the output display.
   - The app's own schedule file.
   - Importing EW schedules and packages, once a real `.ewsx` has been
     examined.
6. **Extras**, in this order:
   - alerts and nursery messages;
   - the stage display;
   - clocks and countdowns;
   - a phone remote served over the local network;
   - song usage reports (dropped: CCLI reports aren't needed).

## Checking against the original

- **Formats:** the importers are tested on the demo package and the three
  bundled Bibles.
- **Rendering:** compare screenshots against EasyWorship running on this Mac.
  rea's `capture-native-ui-scenario` can drive it. This needs the app
  installed, and only the trial mode if there is no licence.
- **Open questions** are listed at the end of [formats.md](formats.md).
