# UI and UX revamp

A plan for the operator window, written 27 October 2026 after the core
features were done. It is based on screenshots of the current app at
1600×1000, 1366×768 and 1280×720 (church laptops are often the smaller two).

## What is wrong now

### Things that stop work during a service

1. **At 1366×768 and below, the slide thumbnails are cut down to a sliver.**
   The preview and live screens take all the height, so the operator cannot see
   or pick the next slide. This is the operator's main job.
2. **The live controls are spread out.**
   - Black, Clear and Logo sit at the far right of the top bar. They look the
     same as "Import…".
   - Live itself has only ◀ ▶.
   - Nothing shows the output's state at a glance (black, cleared, alert
     showing, output window open).
3. **The editors cover the Live panel.** The song and theme editors open as
   modal dialogs over Live, so the operator can't see what is on screen while
   editing.
4. **The import status makes the top bar wrap.** It goes into the top bar as
   free text. At 1366×768 that text splits "Open output" and "Import profile
   folder…" onto two or three lines. At 1280×720 the Alerts popup then covers
   Black, Clear and Logo.

### Things that are confusing or untidy

5. **Schedule list:**
   - The type column is too narrow ("PRESENTATIONIntroduction").
   - A struck-through item (a missing song) gives no reason.
   - Adding something from the library is explained only by a note at the
     bottom ("Double-click a song…").
6. **Thumbnails:** the thumbnail label sits on top of the slide's own credit
   line, so neither can be read.
7. **Library:**
   - Media is a list of file paths, without pictures, with only "Use as logo"
     on each row.
   - Presentations has no thumbnails.
   - Scripture shows 66 book buttons but no chapter or verse picker.
   - Every theme card has four buttons (Default, Apply to item, Edit, Copy).
8. **First run:** two black screens and an empty table. Nothing leads the
   user through importing or opening the output.
9. **Missing basics:**
   - Nothing on screen lists the keyboard shortcuts.
   - Focus is hard to see.
   - There are no icons, only text buttons.
   - The panels can't be resized.

## Direction

Keep EasyWorship's layout, because operators moving from EasyWorship already
know it:

- the schedule on the left;
- preview and live in the middle and on the right;
- the libraries along the bottom.

What changes is the balance between the parts, and how clean they look.

```
┌───────────────────────────────────────────────────────────────────────────┐
│ ≡ Presenter   Sunday Service ▾        [output ● on]  [stage ○]  ! alerts  ? │
├────────────┬───────────────────────────────┬──────────────────────────────┤
│ SCHEDULE   │ PREVIEW · Amazing Grace  ✎ ⏎ │ LIVE · A Heart Like Thine     │
│ + ▾        │ ┌──────────┐                  │ ┌──────────┐  ◀  ▶          │
│ ▪ Amazing  │ │  small   │  V1 V2 C  V3 ... │ │  small   │  BLACK CLEAR  │
│ ▪ Heart  ● │ │ monitor  │  (slide grid,    │ │ monitor  │  LOGO         │
│ ▪ Jn 3:16  │ └──────────┘   wraps, scrolls)│ └──────────┘  transition ▾ │
│ ▪ Intro    │                               │  V1 V2 [C] V3 (grid)          │
├────────────┴───────────────────────────────┴──────────────────────────────┤
│ Songs │ Scripture │ Presentations │ Media │ Themes        🔍 search         │
│ list or thumbnail grid                     │ detail / lyrics preview        │
└───────────────────────────────────────────────────────────────────────────┘
```

(▪ is a type icon: song, scripture, presentation or media.)

- **Monitor sizes:** the monitor is as large as the panel allows while still
  leaving one whole row of thumbnails below it, at every screen size.
  - When there is room for less than two rows, the thumbnails become one
    strip that scrolls sideways.
  - The selected slide always scrolls into view.
- **Live controls together:** Black, Clear, Logo, ◀ ▶ and the transition sit
  together in the Live panel.
  - Each button lights up when it is on, the way the output already
    shows it.
  - The top bar keeps only output and stage status, alerts and help.
- **One File menu (≡):**
  - Import package or Bibles…
  - Import profile folder…
  - New, Open and Save schedule
  - Open output and Open stage
- **Messages** become small toasts at the bottom, not text in the top bar.
- **Editing never hides Live.** The song and theme editors open in the
  library area or the preview area. See question 1 below.
- **Resizable panels** using splitters. The sizes are remembered in
  localStorage.
- **Icons:** Lucide (ISC licence), bundled with the app. No EasyWorship icons
  or artwork.
- **Nothing from a CDN.** Fonts and icons ship with the app, because booth
  machines are often offline.
- **Keyboard first:**
  - `?` opens a list of shortcuts.
  - Focus rings are visible.
  - Every action in a menu also has a shortcut where EasyWorship has one.
- **Dark theme by default.** It is what booths use, and it matches the
  current colours.

## Look and feel

The user's aim is a professional, modern app that doesn't look AI-generated.
The models are tools operators already trust: ProPresenter 7, DaVinci
Resolve, Figma and Linear. That means:

- **Dense and calm, not airy.** A booth operator wants many items on one
  screen. Use compact rows (28 to 32 px), small type (12 to 13 px for chrome,
  with a clear scale), and few borders. Separate areas by surface colour, not
  outlines.
- **One accent colour, used for meaning only.** Red means live, the accent
  means selection or focus, and amber means a warning. Avoid:
  - gradients, glows and glassy blur;
  - emoji;
  - rounded "cards" everywhere;
  - big hero headings;
  - purple-to-blue accents.
- **Tight, consistent geometry:**
  - a 4 px spacing grid;
  - two corner radii (4 and 6 px);
  - one icon size per context;
  - text, numbers and icons aligned to a baseline.
- **The content is the colour.** The chrome stays neutral grey so that slides
  and thumbnails stand out, the way video tools do it.
- **Design tokens first.** Colours, spacing, type and radii are CSS variables
  defined in one file, so no panel improvises its own values.
- **Subtle, quick motion only:** at most 120 ms on hover and menus, and none
  on anything the operator watches during a service.
- **A visual target before code.** The phase 1 layout is mocked up first
  (as a static page in the app's own stack, or in Figma), and agreed before
  the panels are rebuilt.

## Phases

Progress:
- **Phase 0:** done, `73a5e81`.
- **Phase 1:** done. `tools/e2e/layout.mjs` checks the window at 1280×720,
  1366×768, 1600×1000 and 1920×1080, and is part of `npm run check`.
- **Phase 2:** done, with two changes from the plan:
  - Songs show the matching lyric line beside the title instead of a separate
    lyrics pane, because Preview already shows the words.
  - Recent passages are left out.
- **Phase 3:** done.
  - The editors take the library's place, which gets more of the height
    while one is open.
  - Leaving an editor with unsaved changes asks first. ⌘S (Ctrl+S) saves.
- **Phase 4:** done.
  - Every text colour passes WCAG AA (4.5:1). White text sits on darker
    fills (`--accent-fill`, `--live-fill`).
  - The stage display has a countdown, started from the Alerts popover.
  - The phone remote matches the new look and shows the live slide's words.
    It shuts a device out for five minutes after five wrong PINs.
  - A light theme, added later, with its contrast checked by `layout.mjs`.
- **Since (28 October):**
  - Settings became a dialog with pages: Account, Logo, Appearance, Screens.
  - A media card's actions moved into a menu (⋯): Set as logo, start a theme
    with it, Delete. The Media tab gained **Add pictures and videos…** and
    takes dropped files.
  - Songs can be selected several at once; a bar then offers Add to schedule,
    Add to collection and Delete. A song row's menu (⋯) holds its
    collections and Delete.
  - Presentations, Bibles (the menu beside the Bible list) and themes have
    Delete in their menus.
  - The schedule panel has a History section at its bottom, as VS Code's
    Outline and Timeline sit under its files. It's collapsible, opens at half
    the panel, and can be resized. Its entries work like library items.
  - Schedule items can carry a note, shown under the title.
  - The top bar has **Update ready** when a new web version is waiting; the
    planner shows a **Planner** label and no live controls.
  - Song rows' buttons (+, edit, ⋯) are one aligned line.
  - The Media tab has **Add a link…** and a **Links** filter; Live has
    **Play** and **Pause** for a video from another site.

Each phase lands with `npm run check` passing, and with before and after
screenshots taken from `tools/e2e/out`.

### Phase 0: groundwork, with no visible change

- **Separate the e2e tests from the markup.** About 20 selectors depend on
  class names and structure (`.schedule li`, `.preview .thumbs li`,
  `.live .thumbs li.selected .thumb-label`, `.toolbar .mode.active`,
  `.theme-grid li`, `td:first-child`, `.library select`) or on button text
  ("Go live ⏎", "Edit", "Default"). Move them to roles, labels or a
  `data-testid`. Otherwise the revamp breaks the very tests that should
  protect it.
- **Split `styles.css`:**
  - stage CSS (`.stage`, `.text-fit`, transitions), used by the output, stage
    display and render pages;
  - operator CSS.

  Restyling the operator view must not change how slides render. The render
  check proves that.
- **Break up `operator/App.tsx` (673 lines)** into a top bar, Schedule,
  Preview, Live, Alerts and Remote, plus a small state hook. Behaviour stays
  the same.
- **Add an e2e scenario at 1366×768 and 1280×720.** It fails if:
  - any operator control is clipped, overlaps another or is pushed off
    screen;
  - the selected slide's thumbnail is not wholly visible.

  This is the operator-view counterpart of `overflowingText`. It is expected
  to fail until phase 1, so it lands at the end of phase 1. Phase 0 only
  writes it.

### Phase 1: layout and live controls

- The new layout, with monitors of fixed size and splitters.
- The live control group in the Live panel, lit by state.
- The File menu and a tidy top bar with status lights (output open, stage
  open, alert showing).
- Toasts for import results and errors.
- Lucide icons.
- **Schedule list:** an icon for each type instead of the narrow text column,
  and a reason shown on a missing item ("Song not in library — re-import or
  remove").
- **Thumbnails:** the label moves into a strip under the slide, so it no longer
  covers the credit line.

### Phase 2: library

- **Media:**
  - a grid of thumbnails, with video thumbnails taken from the first frame;
  - `+` (add to schedule) and "Set as logo" on hover;
  - filtering by pictures or videos.
- **Presentations:** a grid of thumbnails of the first slide.
- **Songs:**
  - the table, plus a lyrics pane for the selected song;
  - a `+` button on each row;
  - search that highlights the matching lyric line.
- **Scripture:**
  - book, then chapter, then verse range, picked by clicking, alongside the
    typed reference;
  - recent passages listed.
- **Themes:**
  - cards with one menu (⋯) holding Set as default, Apply to item, Edit,
    Copy and Delete;
  - song and scripture themes kept in separate sections.
- **First run:** a short checklist to:
  - import a package or profile;
  - import Bibles;
  - open the output on a second screen.

### Phase 3: editing that never hides Live

- The song editor opens in the library and preview area. It keeps its
  slide-by-slide preview. The schedule and Live stay visible, and B, C, L
  and the arrow keys keep working while it is open.
- The theme editor opens there too, and its preview is drawn at the real
  monitor size.
- Unsaved changes are kept if the operator switches tabs, and an editor can
  be closed with Esc.

### Phase 4: polish

- **The `?` shortcut sheet.** Check focus order and labels with the
  accessibility review, aiming at WCAG AA contrast in the operator view.
- **A light theme,** if wanted (see question 2).
- **The stage display:** clearer next/current layout, and a countdown timer
  next to the clock.
- **The phone remote:**
  - matches the new look;
  - shows a thumbnail of what is live;
  - locks after 5 wrong PIN attempts.

## Questions for the user

1. **Editors:** inside the main window (a drawer over the library and preview
   areas, recommended), or as a separate window (good with two monitors, but
   the browser version would need a popup)?
2. **Light theme:** is one needed for daytime or brightly lit rooms, or is
   dark only fine?
3. **Order:** should a Windows build (and an Intel Mac build) come before the
   UI work? Most EasyWorship users are on Windows, and today only a macOS
   arm64 `.dmg` exists.
