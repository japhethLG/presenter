# Architecture

```
packages/core     the data model and EasyWorship importers (no DOM, tested in Node)
apps/web          the operator console and the output window (React, Vite)
apps/desktop      Electron: the web build plus output on the second display
apps/server       the sync server: accounts, their libraries and files (Node, node:sqlite)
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
- `openBible.ts` reads free Bibles in Zefania XML into the app's own Bible
  format (JSON, stored gzipped; a `bibles` record says `format: "json"`), and
  opens it in the same shape as an `.ewb`. It knows the books' usual names in
  English and Cebuano for files that don't name them. References find books
  by these names, without a leading "Mga" or "Ang", and by their English
  names in a Bible of another language.
- `pptx.ts` reads PowerPoint files as presentations, with `xml.ts`, a small
  XML reader (core has no DOM).
  - A slide's shapes take what they leave out from their placeholder in the
    layout, then the master, then the master's text styles, as in
    PowerPoint. Colours resolve through the theme's scheme and the master's
    colour map.
  - Kept: backgrounds (solid, gradient, picture), text boxes (one font, size,
    colour, weight and alignment each; bullets as "• "), filled shapes,
    pictures, groups, the transition and the automatic advance. A 4:3 deck
    keeps its shape, centred on the 16:9 stage.
  - Left out, and reported: charts, tables, SmartArt, video, and pictures
    browsers can't show (EMF, WMF, TIFF).
- `scheduleFile.ts` packs and unpacks the app's schedule files. Unpacking
  validates the file and says what is wrong with it. A file carries copies
  of the songs and themes its items use; when it is opened, the library's
  own copies take precedence.
- `scripture.ts` parses references such as "Jn 3:16-18", "1 Cor 13" and
  "Jude 3". Since 0.29 any mark but a dash separates a chapter from its
  verse: "genesis 1 1", "gen 1.1", "ps 23 v 4", "rom 8 28 to 30", and three
  numbers in a row are a chapter and a range ("jn 3 16 18"). A book's name a
  letter or two wrong ("genisis", "mathew") is read as the one book it's
  nearest to, but only with a chapter after it, so words of a verse are never
  taken for a book. When a few letters fit several books ("jo", "jn"), the
  one most often read wins (`bookRank`).
- `complete.ts` is the search boxes' inline completion: the rest of a book's
  name (`completeBook`) or a song's title (`completeTitle`), shown greyed
  after what is typed by `shared/ui/useInlineCompletion.tsx`; Tab or →
  takes it, a deletion or Escape puts it away. The operator's song and
  scripture boxes have it, and so do the remote's, which get each Bible's
  book names with the library. A passage added from the scripture box keeps
  its proper form ("genisis 1 1" is added as Genesis 1:1).
- `slides.ts` turns an item into slides:
  - songs: one slide per section, with the credit on the first;
  - scripture: one slide per verse, with the reference as the caption;
  - media: the file full screen.

## web

- **Its pages.**
  - `index.html` is every page people or windows open, by address, in one
    router (`src/router.tsx`): the operator console at `/`, the planner (the
    same window without Live) at `/plan`, signing in at `/sign-in`, the
    public songs page at `/songs/…`, the phone remote at `/remote/…` (and at
    `/` on Presenter Companion), and the output and stage windows the
    operator opens, at `/output` and `/stage`.
  - `office.html` is LibreOffice, in a hidden frame of the operator window
    (see "LibreOffice in the browser").
  - `listen.html` is listening for verses, in another hidden frame (see
    "Listening for verses").
  - `render.html` is used only by the render check.

  The hidden frames are documents of their own: no React, no routes, and
  LibreOffice's frame needs a header for the whole document. How the
  addresses reach the page is under "Pages and their addresses".
- **Shared code** (`src/shared/`), used by more than one page:
  - `data/`: `store.ts` is this device's copy of the library, `sync.ts`
    keeps it in step with the server, `account.ts` is who is signed in here
    (on its own, for the pages without the library), and `documents.ts`
    reads Word and PDF files;
  - `routing/`: what the routes share: `paths.ts` (where the site is, for
    the basepath, and the companion's remote), `auth.ts` (the sign-in guard,
    and the check on where to go after signing in) and `page.ts` (one page
    per document);
  - `platform/`: `platform.ts` (the desktop app or the browser, and the bus
    to the output windows), `companion.ts`, `screens.ts` and `offline.ts`;
  - `slides/`: drawing slides, for every page that shows them:
    `SlideView.tsx`, `TransitionStage.tsx`, `FillScreen.tsx`, `Embed.tsx`,
    `Alerts.tsx` and `MediaPlayback.ts`;
  - `ui/`: the operator window's component library (Button, the fields,
    Menu, Popover, Dialog, Panel, Toast, Empty, Kbd…), in Tailwind, a file
    each, imported from `ui/index.ts` (docs/styling.md).
- **Every stylesheet** (`src/styles/`, docs/styling.md): the design tokens
  (`tokens.css`), the Tailwind theme built on them (`app.css`), the slides'
  fonts and element defaults (`fonts.css`, `slides.css`), and each page's
  stylesheet (`operator.css`, `songs.css`, `remote.css`, and `screens.css`
  for the output, the stage display and the render check).
- **The operator console** (`src/operator/`):
  - `pages.tsx` is its routes' components: the operator, the planner and
    sign-in, and their layout, which starts the window (its stylesheet, its
    appearance, the offline copy); `App.tsx` lays it out;
  - `state/`: its state and logic, a hook per domain, which `useOperator.ts`
    calls in order and returns as one object (`Operator`). `App.tsx` calls it
    and hands the result down through `OperatorContext.tsx`
    (`OperatorProvider`); the components read it with `useOperatorContext()`.
    The hooks, in the order they are called (their effects run in that order):
    - `useStatus.ts` (the status line) and `useSettings.ts`;
    - `useLiveTabs.ts`: Preview, Live's tabs and the one on the output, the
      output's mode; `usePresenting.ts`: the presenting window's lock;
    - `useDialogs.ts` (which editors and dialogs are open) and `useAlerts.ts`;
    - `useCompanion.ts`: what the companion can do here (`officeApps`);
    - `useHistory.ts`: the History, and (`useHistoryRecording`, called by
      `useLive`) the entries written as things go live;
    - `useLibrary.ts`: songs, themes and templates, presentations, Bibles,
      collections, media, links and kept files, loading them, and what only
      the library takes part in; `libraryFiles.ts` holds its file helpers;
    - `useSchedule.ts`: the open and saved schedules and schedule files;
      `useSync.ts`: changes from other devices;
    - `useDecks.ts`: decks as PowerPoint files and their drawing by
      PowerPoint or LibreOffice, documents' pages, templates edited in
      LibreOffice; `useImports.ts`: importing files, profiles and lyric
      sheets, and the queue of documents to ask about;
    - `useSlides.ts`: what each item shows, and Preview's and Live's slides;
    - `actions.ts`: what spans domains (saving a song; deleting from the
      library what the schedules or Live's tabs show), a plain function;
    - `useLive.ts`: going live, Back, stepping, auto-advance, the state sent
      to the output and the bus, with `useSlideshow.ts` (LibreOffice's
      slideshow on the output), `useMediaPlayback.ts`, `useShortcuts.ts` and
      `useOutputWindows.ts`.

    Each hook gets what it needs of the ones before it as arguments. Beside
    them are `appearance.ts`, `drag.ts` and `shownVerse.ts`;
  - `layout/`: the window's frame: `TopBar.tsx` (with `UpdateButton.tsx`),
    `Splitter.tsx`, `panelSizes.ts` (the panel sizes, remembered) and
    `Shortcuts.tsx`;
  - `library/`: `Library.tsx` is the library's tabs, a file each
    (`Songs.tsx` with `SongFilters.tsx`, `Scripture.tsx`,
    `Presentations.tsx`, `Media.tsx`, `Themes.tsx`), with `Card.tsx`,
    `text.ts` and `types.ts` shared between them;
  - `schedule/`: `SchedulePanel.tsx` and `SchedulePicker.tsx`;
  - `live/`: `SlidePanel.tsx` is Preview and Live; `LiveControls.tsx`,
    `LiveTabStrip.tsx`, `MediaControls.tsx` and `PageControls.tsx` are Live's
    controls;
  - `editors/`: `SongEditor.tsx` and `ThemeEditor.tsx`, `OfficeEditor.tsx`
    (LibreOffice's), `OfficeAppEditor.tsx` (PowerPoint or Word through the
    companion) and `TemplateAi.tsx`;
  - `documents/`: `DocumentImport.tsx`, `LyricSheetImport.tsx`,
    `LinkDialog.tsx` and `DocumentSlides.tsx` are the dialogs for importing a
    document, songs from a lyric sheet, adding a link, and slides and verses
    from a document by AI; `DeletePresentation.tsx` asks before a
    presentation goes; `MediaPicker.tsx` picks a picture or video from the
    library or adds one from the computer, for a theme's background and for
    the logo;
  - `settings/`: `Settings.tsx` is the Settings dialog, with `Account.tsx`
    for signing in, the sync button and the account page, `Companion.tsx`
    and `Updates.tsx`;
  - `listening/`: listening for verses (`useListening.ts`, `HeardStrip.tsx`)
    and autopilot (`autopilot.ts`, `useAutopilot.ts`);
  - `remote/`: the phone remote's side here (`useRemoteHost.ts`,
    `RemotePanel.tsx`);
  - `alerts/AlertsForm.tsx`, and `history/History.tsx`, the History section
    under the schedule.

  Everything is styled with Tailwind utilities in the components
  (docs/styling.md); each page's stylesheet (`styles/operator.css`…) imports
  `styles/app.css` first. The slides are utilities too, in `shared/slides/`, so the output,
  stage display and render-check pages need none of the operator's styles.
  Icons are Lucide (ISC licence), bundled.
- **The phone remote** (`src/remote/`): `Remote.tsx` lays the page out, with
  a file per panel (`LivePanel.tsx`, `PreviewPanel.tsx`, `SchedulePanel.tsx`,
  `LibraryPanel.tsx`, `SpeakerView.tsx`, `AlertsSheet.tsx`, `PairScreen.tsx`,
  `TopBar.tsx`) and the parts they share (`Monitor.tsx`, `SlideGrid.tsx`,
  `ItemRow.tsx`, `MediaControls.tsx`, `slides.ts`, `parts.ts`); `client.ts`
  is its connection (docs/remote.md).
- **Storage** (`store.ts`): each device keeps its own copy of the library,
  and everything works from that copy, so the live output never waits on the
  network.
  - IndexedDB, database `presenter`, holds the large records: `songs`,
    `themes`, `presentations`, `bibles` and `media`. A Bible or media record
    names its file by SHA-256; the files are in the `files` store.
  - `localStorage` holds the small records that change with every click: the
    saved `schedules`, the `collections` and the account's `settings`. Chrome
    aborts IndexedDB writes still in flight when a window closes or reloads,
    which lost the last schedule edit (the e2e test caught it); localStorage
    writes are synchronous.
  - What belongs to this device only (the open schedule, light or dark, which
    screens the output and stage display use, the panel sizes) is never
    synced.
  - Pictures and videos added in the app go under `Images/` and `Videos/`,
    the paths the Media tab shows. A name another file has gets a number.
    Pictures from PowerPoint files are kept under `PowerPoint/`, and a
    document's pages and its kept original under `Documents/`. They go with
    their presentation when it is deleted, or when the same file is imported
    again.
  - Every change also goes into an outbox: the `outbox` store for the large
    records, `presenter.pending` for the small ones.
- **Presentations are files** (`core/pptxWrite.ts`, `core/pptx.ts`,
  `OfficeEditor.tsx`): a presentation's slides are read from its PowerPoint
  file (`source`), and it is edited as that file in LibreOffice (below);
  there is no editor of the app's own. Save keeps the file and reads the
  slides again (`saveDeck`).
  - **What shows is LibreOffice's drawing** of the file: each slide a
    picture (`PresentationSlide.drawn`, 3840 wide, and 480 for thumbnails,
    WebP, under `PowerPoint/<id>/slide-N.webp`), so what the operator sees
    in LibreOffice is what goes on screen, mixed formatting, shapes,
    rotation, charts, tables and SmartArt included. The slides are drawn
    after the deck is kept (`drawLater`, `drawnSlides`), one deck at a
    time, the app's own drawing shown till then: from the PDF a save in
    LibreOffice brings with the file, else (an import, AI slides, an
    EasyWorship presentation's first file) in a hidden LibreOffice. 45
    slides take about 20 s here (most of it making the 4K pictures), 4.6 MB
    of them and 0.5 MB of thumbnails. "Draw with LibreOffice", on a
    presentation's menu, draws one made before, or one it couldn't draw
    then.
  - The slide's own boxes and pictures (`core/pptx.ts`) are still read:
    for its words (the stage display, the remote, history), its
    transition and advance, and the app's own drawing, which shows where
    LibreOffice can't run (Firefox and Safari), until it has drawn, and for
    a slide with a video (a PDF can't hold one). When the PDF's pages
    aren't the deck's slides (hidden slides are left out of both), the deck
    stays as the app draws it, and the status says why.
  - Side by side on template decks, a real file and a slide of mixed
    formatting (tried with the real LibreOffice): template decks were the
    same, to a line wrapped differently; the mixed slide kept, only in
    LibreOffice's drawing, a red bold word in a sentence, an underline, a
    rotated box and an oval. LibreOffice has look-alikes for fonts it
    doesn't carry (Georgia, Tahoma, Verdana); Calibri, Cambria, Arial,
    Times and Courier have metric-compatible ones (Carlito, Caladea,
    Liberation).
  - The app writes a PowerPoint file only where there is none yet: slides
    made by AI, a new presentation (a title slide in the default template),
    and an EasyWorship presentation the first time it is edited.
    `writePptx` writes each slide as what it shows: a background, then text
    boxes and pictures of its own.
  - What LibreOffice would lose on its save is kept where it keeps it, tried
    on its saves: a picture's library path in its description, a text
    shadow in the box's name, a video background as a shape named after the
    video, a slide with no background of its own (the app's theme shows) by
    the theme's name, and Push, Cover and Reveal from the left or right written
    mirrored (its save mirrors them back). An auto-advance needs a
    transition to survive, so a slide without one gets the default fade.
    Push, Cover, Reveal and Wipe come back at LibreOffice's 0.5 s.
  - On save, a picture is the library's own file again by that path, else
    by its content (SHA-256), so saving doesn't copy pictures.
  - A presentation made in a template (AI slides, a new one) is written
    with the template's master and a layout for each kind of slide: its
    background, rules and bars, and its heading's and text's placeholders in
    the template's type; each slide is on its kind's layout, its rules and
    bars the layout's. LibreOffice makes each layout a master page, so a
    slide added after a point in Impress has the point's background, rules
    and type (tried: the deck's own slides come back as written, the added
    one with its layout's look). The theme is named "Presenter template", so
    such a slide's background is its layout's.
  - Deleting a presentation with a file of its own asks whether to keep the
    file (`DeletePresentation.tsx`). Kept, it is a media record under
    `Files/`, listed in Media, Documents, to download, import again, delete,
    or make slides and verses from by AI; so can a document's pages, their
    original kept.
  - A presentation of a document's pages is edited as the document, when
    it was kept: its pages are drawn again from the PDF LibreOffice saves
    with it.
- **Slide templates** (`core/templates.ts`, `core/designs.ts`,
  `core/templateFile.ts`, the Themes tab, `TemplateAi.tsx`,
  `POST /api/ai/template`): a template is a theme of kind `presentation`,
  edited in LibreOffice. It starts as a design and its look (`look`): the design lays
  out every kind of slide made from a document (its title, a section, a
  point with its items, text, a quotation, the closing) as one family, and
  the look gives its background, accent colour, and the fonts and colours
  of headings, text and small labels.
  - Four designs: Modern (left-aligned, an accent rule), Classic (centred,
    fine rules, for a serif), Bold (the title and sections on the accent, a
    bar beside points) and Minimal (type alone, wide margins). Rules and bars
    are boxes with a fill and no text, so they survive a PowerPoint file and
    LibreOffice's save (tried on one: every part comes back as written).
  - Each slide is laid out on its layout's frame (`designFrame`: a statement
    for the title, a section or the closing; a page for a point, text or a
    quotation), which fixes its background, rules and bars whatever the
    slide says, so a PowerPoint file's layouts can carry them. A heading's
    box is sized to its text, and the text starts under it. Type is large
    for the back of a church; text fits by shrinking.
  - `readableLook` keeps every colour readable: headings and labels at 3:1,
    text at 4.5:1 (WCAG AA) against the background and, in Bold, the accent;
    a colour that doesn't reach it turns white or near-black. A unit test
    checks every built-in on every kind of slide. Colours a church chose in
    LibreOffice are kept as they are.
  - The built-ins (ids older than their looks): Charcoal (Modern, dark),
    Paper (Minimal, light, a serif heading), Midnight (Classic, navy and
    gold) and Ember (Bold). Like the Default themes, they can be edited
    (`themesOf`), and "Reset to original" takes the edit away.
  - The app carries two fonts, Inter and Source Serif 4 (`styles/fonts.css`, Latin,
    SIL Open Font License), so slides look the same on every screen and
    offline. LibreOffice in the browser has them too (`office/fonts.ts`:
    fontsource's WOFF files made TrueType again and written into its font
    folder before it starts), so it draws a template's slides as the app
    does.
  - A template is edited in LibreOffice as a PowerPoint file
    (`templateFileOf`): an example slide of each kind (Decision-Making's
    words), each on a layout named after its kind, with every box the kind
    has (empty where the words don't fill it). The heading, text and label
    boxes are named (`BOX_NAMES`: "Presenter heading", "Presenter text",
    "Presenter label"), and LibreOffice keeps shapes' and layouts' names.
    On save (`framesFromFile`), each kind's example (by its layout's name,
    else its place) gives that kind's frame (`Theme.frames`): its background,
    its pictures (kept under `Templates/<id>/`), its rules, bars and fixed
    text, and its three boxes as styled and placed there. A box the example
    lost is the template's earlier one, and the save says which examples.
    `templateFrame` is the frames when there are some, else the look's
    design. The file is kept at `Templates/<id>/template.pptx`, and edited
    again from there.
  - Frames are read from the slides, not from the masters: LibreOffice's
    PowerPoint export of masters and layouts loses their type (it moves it
    into the runs and drops bold) and gives layouts its own placeholder
    geometry, while slides come back as written. Unit tests read the
    built-ins' files back as their designs, both as written and as saved by
    the real LibreOffice (`test/fixtures/*-template-libreoffice.pptx`), and
    an edited copy (a heading's colour, a box moved, a logo added, a box
    deleted) changes only that.
  - A template's files (its file, its pictures) go when it is deleted or
    reset, unless another template or a presentation uses them; a
    presentation's files that a template uses stay when it is deleted.
  - A template made before looks (or EasyWorship's presentation themes)
    still lays slides out with its caption box as the heading and its text
    box as the body; edited in LibreOffice, it is first given a look
    (`lookOfTemplate`).
  - A default in Settings (`presentationTemplateId`) is the one AI slides and
    new presentations start with.
  - Templates come from "New template" (a copy of the default one, opened
    in LibreOffice and kept when saved), from a PowerPoint deck's look
    (`templateFromSlides`: its background, its top text box's type for
    headings and its largest other's for text, then finished in
    LibreOffice), or from the AI, which answers only with a design, colours
    and fonts from the list (`TEMPLATE_SCHEMA`, `templateFromStyle`). A
    template card has Edit in LibreOffice, Rename and Duplicate. The theme
    editor is for song and scripture themes only.
  - A presentation's own text boxes fill each line, as PowerPoint does; song
    and scripture lines keep EasyWorship's balanced halves.
- **Slides and verses by AI** (`DocumentSlides.tsx`, `POST /api/ai/slides`,
  `apps/server/src/ai/helper.ts`):
  - The browser numbers the document into blocks (`documentBlocks`): each
    heading whole, every other line split into its items and their
    sentences (`Intl.Segmenter`). A list written in one paragraph,
    "(1) … (2) …" or "(a) … (b) …", is cut at its markers only where they
    count up from 1 or a ("(v.7)", "(14)" and "(Proverbs 18:13)" stay put),
    and each item is a line of its own. A label the splitter cuts off ("I.",
    "A.") and a piece that can't start a sentence ("5): He begins…" after
    "(v.") join the sentence again. Tables are left out; the document's
    pages show them. A PDF's lines are joined into paragraphs again by the
    gaps between them (`readPdf`), so a wrapped sentence stays whole.
  - The server asks Claude, against a JSON schema (`SLIDES_SCHEMA`), for the
    document's outline as slides, by block numbers only: a kind (title,
    section, point, text, quote, closing), a heading block, the section a
    point is under, and the first and last block of the text. The
    instructions say to follow the outline exactly and put every sentence on
    a slide; the only blocks left out are listed, each as a cue for the
    speaker ("Transition:", "The second guideline is"), a note to them
    ("[Comment on each point.]") or a repeat. It also says whether the
    outline is the document's own or one it proposes (a manuscript with no
    marked points), with a note to the operator.
  - The server checks the answer (`checkedPlan`): numbers the document
    hasn't are dropped, slides are put in order with no block on two, and it
    works out which blocks are on no slide and not left out (`unplaced`),
    which the dialog shows as missing. The Bible passages come too, each
    with the block it came up in and how (a reference given, named in
    words, or quoted with none), and for a sermon, songs from the library.
  - The dialog shows the outline first: each slide with its section,
    heading and text, what was left out and why, and anything missing. The
    operator can send it back with feedback ("put the story on a slide of
    its own"), as many times as needed. Each revision sends the document,
    the previous answer (checked again by the server) and the feedback; the
    rounds are listed. The words stay the document's own whatever is asked.
  - Then the slides are made from those blocks (`slidesFromPlan`), so they
    hold only the document's own words. A point shows its section above its
    heading; a long one goes on as many screens as it needs, between its
    items, with its heading on each; a note left out inside it isn't shown.
    The verse text always comes from the church's Bible; the passages go
    into the schedule as scripture items.
  - At most 60,000 characters, and 60 requests per account a day (an
    outline and a few rounds of feedback each). The first planner,
    `POST /api/ai/plan`, which let Claude write and summarise slide text, is
    gone.
  - Claude is a function the API is given (`createApi(data, { ai })`). Today
    it's `socketAi`: the helper on the host, which runs the signed-in Claude
    Code CLI with `--tools ""`, no MCP servers or skills, in an empty folder,
    one at a time. The tests give a stand-in. Moving to an API key replaces
    only that function.
- **Links** (`core/links.ts` `embedOf`, `Embed.tsx`, `LinkDialog.tsx`):
  - A link becomes the site's player address, a still (when the address gives
    one, else the site's oEmbed `thumbnail_url`), and whether its player takes
    play and pause (YouTube's and Vimeo's postMessage commands).
  - Only the output window plays it (`EmbedPlayback`); every other view shows
    the still. Link records are media under `Links/`, with no file.
  - The server fetches files at links for an account (`POST /api/fetch`):
    http and https only, at most 1 GB, never to a private address. That check
    runs in the connection's own DNS lookup, so a name can't change between
    the check and the connection, and on each redirect.
  - `POST /api/link-info` gives a video's title and still from its site, and
    always answers.
  - The desktop app's output may autoplay with sound, and its requests to
    YouTube carry a `Referer` (YouTube's error 153 refuses players without
    one).
- **Pages and their addresses.** Every page people or windows open is one
  page, `index.html`, and one router (TanStack Router, routes in code:
  `src/router.tsx`), under the site's root as its basepath (`/presenter/` on
  the site). Only the hidden frames (`office.html`, `listen.html`) and the
  render check (`render.html`) are documents of their own.

  | Page            | Components           | Addresses                                                                         |
  | --------------- | -------------------- | --------------------------------------------------------------------------------- |
  | The operator    | `operator/pages.tsx` | `/` the operator, `/plan` the planner (signed in), `/sign-in?redirect=…`          |
  | The songs page  | `songs/pages.tsx`    | `/songs`, `/songs/<song>`; signed in: `/songs/new`, `/songs/<song>/edit`; `/songs/sign-in` |
  | The remote      | `remote/pages.tsx`   | `/remote` (told its computer after `#`), `/remote/computers` (signed in)          |
  | Output, stage   | `output/Output.tsx`, `stage/Stage.tsx` | `/output`, `/stage`: opened by the operator              |

  ```mermaid
  flowchart LR
    S["index.html: the shell (router.tsx)"] -->|"/, /plan, /sign-in"| O["operator/pages.tsx + its styles"]
    S -->|"/songs/…"| G["songs/pages.tsx + its styles"]
    S -->|"/remote/…"| R["remote/pages.tsx + its styles"]
    S -->|"/output, /stage"| W["Output.tsx, Stage.tsx + their styles"]
    A["/plan, signed out"] -->|guard: beforeLoad| B["/sign-in?redirect=/plan"]
    B -->|signed in| C["/plan"]
  ```

  - **Each page's code and styles load with its route**
    (`lazyRouteComponent`): the shell is the router and the routes' guards,
    nothing more. Each page has its own stylesheet (`styles/<page>.css`: its theme,
    its palette) and sets its body's classes (`usePage`), and a route's
    `head` sets the title, the theme colour and the operator's manifest.
  - **A document shows one page** (`shared/routing/page.ts`): going from one
    to another (the remote to `/sign-in`, sign-in to `/remote/computers`)
    loads afresh, so no page's styles stay on another. The operator and the
    planner are separate page loads too, never a route change: what the
    operator starts (its output windows, the frames, the remote, the
    presenting lock) is the operator's alone.
  - **Typed links.** The router is registered (`Register`), so every `to`,
    route id (`getRouteApi`), parameter and search is checked by TypeScript.
  - **Signed-in routes.** A route that needs the account has a guard
    (`requireAccount` in `shared/routing/auth.ts`, its `beforeLoad`): signed
    out, it goes to a sign-in route with the address to come back to as
    `redirect`. It looks only at this device's sign-in (`account.ts`), never
    the server, so the pages open offline. The desktop app always passes: it
    works without an account. Signed out while open (`onSignedOut` in
    `sync.ts`: here, by another device, or the password changed), the router
    checks its guards again (`router.invalidate()`). The remote signs in on
    the operator's `/sign-in`.
  - **Where to go after signing in** is only ever an address on this site
    (`safeRedirect`): another site's address, `//host` or a full URL goes to
    the site's start instead.
  - **On Presenter Companion** the remote is at `/`, alone. The operator page
    gives the companion `index.html` marked `data-page="remote"`
    (`uploadFiles` in `useRemoteHost.ts`), under the name `/remote.html`,
    which installed companions serve at `/`. Marked, the router maps `/` to
    `/remote` (`companionRewrite` in `paths.ts`). The companion gets the shell
    and the remote's chunks only (`remoteFiles` in `vite.config.ts`).
  - **A reload at any address** reaches `index.html` in four places: the
    site's Caddy (`deploy/Caddyfile`), the dev and test servers (Vite's own
    fallback), the offline copy (`pageOf` in `sw.js`) and the desktop app
    (its `app://` handler). Anything with a file's extension is a file. The
    page sets its `<base>` to the site's root first thing (the script in
    `index.html`, which names the routes' first folders), so its files load
    from any depth. A browser's preload scanner may still ask for them at the
    address's folder (`/songs/assets/…`), before that script has run, so
    those addresses serve the root's files too (`routePage` in
    `vite.config.ts`, the Caddyfile, `fileOf` in `sw.js`).
- **The planner** (`/plan`): the operator window
  (`App.tsx`, `useOperator.ts`) with `planner` set. It has no Live panel,
  output, alerts or remote. It never posts on the output channel, because an
  operator's output may be open in the same browser, and its live keys are
  off.
- **The songs page** (`/songs`, `src/songs/`): the only page with no
  sign-in.
  - It reads `GET /api/public/songs`: every song of the church's account,
    with only their words, credits and links, and its collections for the
    filters. The account is the one named in the server's `config` table
    (`songs-account`), else the only account.
  - It keeps the last answer in localStorage, and the offline copy, so it
    opens without internet.
  - Its routes (`songs/pages.tsx`): `/songs` is the list and
    `/songs/<song>` a song; `SongsLayout.tsx` fetches the songs once for all
    of them and keeps the search and collection while a song is open.
    Adding (`/songs/new`) and editing (`/songs/<song>/edit`) need the
    account, and an account that lets the page add songs (else back to the
    list); signed out, they go to `/songs/sign-in` and come back.
  - Signed in as that account (`/api/me` says `songsPage`), it adds and edits
    songs straight on the server (`sendSong`). It keeps no library of its own.
    An edit first reads the whole record (`GET /api/docs/songs/<id>`), so
    fields the page doesn't show are kept.
- **Documents** (`core/document.ts`, `core/pages.ts`, `documents.ts`,
  `DocumentImport.tsx`, `LyricSheetImport.tsx`):
  - **Pages, as they are.** A PDF's pages are drawn by pdf.js, 2880 pixels
    across, as WebP. A Word or PowerPoint file is first made a PDF by
    LibreOffice (below). Each page is a slide with a `page`: a portrait page
    fills the screen's width, top first, and Live scrolls and zooms it
    (`pageRect`, `LiveState.pageView`); a landscape page shows whole. The
    slide also holds the whole page as an ordinary picture, for versions
    without pages. The original file is kept with the presentation unless
    the operator says not to (`Presentation.source`), to download again.
  - **Slides and verses, by AI.** The browser reads a `.docx` (mammoth.js)
    or a PDF (pdf.js) into paragraphs marked heading, bold, text or table,
    for the AI (below). Nothing guesses at a document's structure or its
    verses without it.
  - **A PowerPoint file** is imported as its slides, as LibreOffice draws
    them (above); there is no choice to make.
  - **Lyric sheets** are their own import, under Songs ("From a lyric
    sheet…"), not a choice for documents: core reads a song for each bold
    line or heading.
  - The readers load only when a document is imported.
- **LibreOffice in the browser** (`src/office/`, `apps/web/office.json`):
  LibreOffice 26.8 compiled to WebAssembly, driven by zetajs. It is built
  here (docs/libreoffice-wasm.md): ZetaOffice's build is 24.2, whose
  slideshow crashes.
  - It runs in a hidden frame, `office.html`, shared by every file drawn
    (`documents.ts officeToPdf`): they wait their turn, and the frame is
    removed after 30 s without one. It needs `SharedArrayBuffer`, so the frame is served with
    `Document-Isolation-Policy: isolate-and-credentialless` (Chrome 137 and
    later). That isolates the frame alone: the usual COOP/COEP headers would
    isolate the whole operator window and block its video players. Firefox
    and Safari don't have the header yet, and are asked for Chrome or a PDF.
  - Its files (`soffice.*`, 281 MB, 55 MB compressed) aren't in git or in a
    build. `tools/dev/office-files.mjs` downloads the pinned version once into
    `.cache/office/<version>/`, checks each file's SHA-256 and compresses it.
    The dev and test servers serve them from there, and `tools/release/deploy.sh`
    puts them beside the site, which sends them compressed as stored.
  - The offline copy keeps them in a cache of their own, the first time
    they're used, and keeps that cache across builds until the version
    changes.
  - The desktop app gives the frame the same header. It downloads the files
    from the website the first time, into its profile.
  - **Editing a presentation's file** (`OfficeEditor.tsx`,
    `office.html?edit`): the same frame, shown, is LibreOffice's own Impress
    or Writer, filling nearly the whole window. The app's Save asks it to
    save the file in its own format and as a PDF, to draw its slides or
    pages again. LibreOffice draws an opened document a moment after it
    says so, so the frame stays hidden ("Opening…") for 1.5 s after, rather
    than show its Start Center.
    The file LibreOffice has open is a copy in its memory, so its own Save
    (menu, toolbar, Cmd/Ctrl+S) is routed to the app's, through a dispatch
    interceptor, and its other file commands (New, Open, Save As, Export,
    Print, Close…) are taken out of the document's menus and toolbar and do
    nothing.
- **History** (`core/history.ts`, `History.tsx`): an entry is written when an
  item goes live, with every slide's words, and again when it leaves Live,
  with the slides that were shown. The history then compares those words with
  the item's slides now to say "changed since" or "deleted". It's a large
  store, `history`, synced like the others.
  - One entry lasts while the same thing stays in its tab of Live (other
    tabs going on the output meanwhile don't end it): `contentKey` (the song,
    passage, file, presentation or link) ignores which schedule, library or
    history it was taken live from. The panel lists them in one list, or
    under Live's tabs (`historyByTab`, per computer). `shown` keeps the slides in the order
    first shown, and `last` the one on screen when it left.
  - The schedule panel's History section lists it.
  - An entry previewed or taken live is its item with the id
    `history:<entry>`. `slidesOf` shows the item as it is now, or, when its
    song, passage or file is gone, the words the entry kept.
- **Offline copy** (`sw.js`, `offline.ts`): a service worker keeps every page
  and file of one build together, written by a small plugin in
  `vite.config.ts` with the build's file list and a version.
  - Pages and files come from the copy, so a version's pages and scripts
    always match, online or not.
  - `/api/` is never kept.
  - A newer build is fetched beside it and waits. **Update ready** (the
    operator asked) or the last window closing lets it take over; it never
    happens by itself during a service.
  - The desktop app doesn't use it: it carries its own pages.
- **Sync** (`sync.ts`), in the operator window only:
  - It sends the outbox, then asks for the changes since the last sequence
    number it saw. It runs soon after a change, every 10 seconds, and when
    the network comes back.
  - A file goes to the server before the record that names it. Files are
    fetched when a record arrives, Bibles first, so a service never waits on
    one; the output window fetches one itself if it is still missing.
  - A change from the server is not applied over one still waiting here.
  - **Files no record names** (a deleted presentation's pictures and
    original, a picture deleted, an edited file's old content) are cleaned
    up on both sides:
    - The server deletes an account's claim on a file when none of its live
      records holds the file's hash and it hasn't been used for a day, then
      the files no account claims (`cleanFiles`: daily, and `node server.js
      clean-files [--dry-run]`). Any live record counts, whatever its store.
    - "Used" is an upload, or `files/missing` answering that the server has
      it. A device asks that before sending the record that names the file,
      every time (it keeps no list of what it uploaded), so a file is never
      cleaned between the two.
    - On a device, a delete or a record replacing a file's content under the
      same name frees the old content at once (`putAll`, `receive`), and the
      operator window sweeps, as it opens, the files nothing names that were
      kept over an hour ago (`sweepFiles`; the hour spares a file whose
      record another tab is about to write).
    - The server keeps a record of every delete (a record with no data):
      the other devices need it to delete theirs. It is small.
  - When the window closes, the small records still waiting go with a
    `keepalive` request.
  - The web version needs an account: its first page is the sign-in. Signing
    out takes the library off the computer, and another account signing in
    replaces it.
  - The desktop app keeps its library to itself until it signs in (the Sync
    button in the top bar, with the server's address). Its library then goes
    into the account; where both have the same record, the newer change wins,
    and a record never changed on the desktop counts as older.
- **The output window.** It follows the operator over the BroadcastChannel
  `presenter-output`. The operator sends the whole live state on every change:
  slide content, theme and Black/Clear/Logo mode. The output says `hello`
  when it opens so it gets the current state.
  - Media never crosses the channel; the output window loads it from
    IndexedDB itself.
  - Blob URLs for media (`platform.ts`) are kept by the file's hash, not its
    path: a picture deleted and added again under its name is another file.
    Each path's last URL is shown at once while that is checked, so slides
    don't flash empty.
  - **A PowerPoint presentation is played by PowerPoint** when the
    companion app can on this computer (`/status` `slideshows`: a Mac with
    PowerPoint, for now): `output/PowerPointShow.ts`, and in the companion
    `apps/companion/powerpoint.ts` and `capture.ts`.
    - The output sends the presentation's file over the companion's
      WebSocket (`ws://127.0.0.1:47320/ws`); PowerPoint opens it and runs
      its slideshow in a window of its own ("browsed by an individual", 16:9
      below its title bar), which takes no focus from the operator's browser
      and goes on drawing while other windows cover it.
    - **Unseen:** PowerPoint's windows (the slideshow's and the
      presentation's own) are on a screen nobody sees
      (`native/capture-window/display.swift`, `capture-window --display`): a
      virtual screen, 1920×1200 at a pixel a point, made with CoreGraphics'
      `CGVirtualDisplay` (which macOS has but doesn't document; DeskPad and
      BetterDisplay use it), placed diagonally off the bottom-right corner of
      the real screens. They touch at a point, which the pointer can cross:
      the helper looks 120 times a second and puts it back at the real
      screen's edge (tried: it works, with a stutter now and then). It is
      made when a presentation is first opened and goes a minute after the
      last one closes (`capture.ts slideshowScreen`).
      - macOS keeps screen settings for each set of screens, and a new set
        starts from defaults: the laptop's "more space" went back to its
        default while the virtual screen was there. The real screens' modes
        and places are put back at once and kept for that set
        (`.permanently`), so it happens at most once per set, mirroring
        included. A real screen plugged in or out while it is there would
        make another new set: it goes, macOS sets the real screens up as it
        kept them, and it comes back, PowerPoint's windows moved onto it
        again (seen for a few seconds meanwhile). Not yet tried with a
        projector.
      - The menu bar's "Hide PowerPoint on an unseen screen" turns it off (a
        projector misbehaving with it): PowerPoint plays behind the
        operator's windows again.
      - The app's screen lists leave it out (`core/screens.ts realScreens`).
      - Where it can't be made, the slideshow's window is at the real
        screen's left edge, behind the operator's windows, as before. (Off
        the screen's edge instead, macOS keeps 40 points of it on the screen.)
    - The companion captures that window with `capture-window`
      (`apps/companion/native/capture-window/main.swift`, ScreenCaptureKit, built by
      `tools/release/build-capture.sh` into the app's Resources), without the
      pointer, and sends its pictures, 1920×1080 JPEGs at up to 30 a second
      (measured: 29.5, about 290 KB each), which the output draws on a
      canvas over the stage. Everything is PowerPoint's own: Morph, 3D
      transitions, videos, triggers, fonts.
      - Chrome's capture (`getDisplayMedia` with `cursor: "never"`, and
        `desktopCapturer`) draws the pointer whenever the operator's mouse is
        over the window, which spans the screen's width: hence the helper.
        PowerPoint's own "pointer always hidden" only holds while it is the
        app in front, which it never is.
      - The window is a little taller than its slide: PowerPoint centres the
        slide in black, where the window's corners round, and the helper
        takes the slide alone, a few points in from each side.
    - Clicks as with LibreOffice below (`slideshowSteps` says when a slide's
      clicks are done). AppleScript can't go to a slide during a show, so a
      slide chosen in Live starts the show again from it, and Previous from
      there starts it from the slide before (unbuilt).
    - A page's presentations are closed when its connection goes, and
      PowerPoint is quit with the last one when the companion started it.
  - **PowerPoint draws the slides, and PowerPoint and Word edit the files,**
    where the companion can (`/status` `pictures`, `editing`; on a Mac).
    Only once Settings has found it on this computer does the app look for
    it unasked (`companion.ts companionKnown`): on a website, looking makes
    Chrome ask about "local network access".
    - Drawing: the companion opens the file unseen, exports a PDF (PowerPoint
      for a deck, Word for a document's pages) and closes it; pdf.js draws
      the pictures from it as from LibreOffice's (`useDecks drawnSlides`,
      `addPages`). LibreOffice draws when that fails.
    - Editing (`OfficeAppEditor.tsx`, `apps/companion/editing.ts`): the file
      opens in front under its own name, in a folder of its own in Office's
      container. The companion watches it; each save there (the file still
      for one poll, 1.5 s) comes back with a PDF exported from the open
      document, and is kept as a LibreOffice save is. Done closes it there,
      the app asking about unsaved changes; its folder goes once it is
      closed (or on the next edit, when the website went first).
    - Pictures replaced under the same paths (a document drawn again) are
      looked up again in every window (`store.ts onMediaChange`).
  - **Else, when chosen, it is played by LibreOffice** (Settings, Screens:
    "Play them in LibreOffice where PowerPoint can't", off by default)
    (`output/Slideshow.tsx`, `office.html?show`, `thread.js startShow`)
    when the output can: one whose every slide LibreOffice drew from its
    `.pptx` (`useSlideshow slideshowOf`). It plays LibreOffice's own
    slideshow, with its click animations, motion paths, 2D transitions and
    fonts, over the stage, which goes black under it. Black, Clear and Logo
    take it off, and the alerts stay above it.
    - **Opened ahead.** The output opens the presentation that is live, or
      the one likely next (in Preview, or next in the schedule: LiveState
      `show`, `showNext`), unseen. It takes about 6 s.
      - Each presentation is opened in a LibreOffice of its own (a new
        frame): a second slideshow in the same LibreOffice loses clicks,
        however the first was ended. The output has one at a time, so while
        one presentation is live the next isn't opened ahead. Taken live,
        that one is opened then, and covers the stage from its second slide.
    - **Clicks.** The operator's Next and Previous become the slideshow's
      clicks (BusMessage `show-step`). It answers where it is, and Live
      follows (`show`): LibreOffice decides when a click leaves a slide, as
      a click during an animation only finishes it, as in PowerPoint.
      Slide changes it makes after its answer are told as they happen
      (`moved`). A slide chosen in Live, or moved on to by its timing, plays
      from its start.
    - **The file** is read from this computer (the operator keeps every file
      the library names): the output never fetches one to keep, which would
      outlast its record if the operator replaced it meanwhile. Not there
      yet: the pictures.
    - **PowerPoint's clicks** (`core/pptxShow.ts forSlideshow`): the copy
      played has each slide's automatic animations (the first group, begun
      with the slide) beside its main sequence, not in it. LibreOffice
      otherwise spends clicks hurrying them, and one on each effect that
      repeats "until the next click", with nothing to see. Slide 26, a
      template deck, took 27 clicks for 19 slides that way; it takes 18, as
      in PowerPoint. The library's file is not changed.
      - Next follows each slide's clicks as PowerPoint counts them
        (`slideshowSteps`): once they have played, it is the next slide, even
        while a transition or the slide's own animations still play
        (LibreOffice would spend it finishing them: pressed once a second,
        Slide 26 took 39 presses). A click still to come waits out the
        slide's transition, read from the file, since LibreOffice says when a
        transition begins, never when it ends.
    - **In step with the operator.** LibreOffice's own timings are off, so
      the operator's are the only ones. Hidden slides are left out, as the
      app leaves them out. Next on the last slide, once its animations have
      played (`slideAnimationsEnded`), goes on to the next item, and never
      reaches LibreOffice's end of the show.
    - **When it covers the stage.** A presentation that became ready while
      one of its slides was live covers the stage from the next slide on.
      LibreOffice shows that slide unbuilt, where the app's picture shows it
      built.
    - **Where it can't play.** Firefox, Safari, a file it can't open, an
      output that doesn't answer within 3 s, or Settings' "Play PowerPoint
      animations on the output" turned off: the pictures, a slide a
      press. While it plays, Live shows a slideshow icon (in its title bar, or on the presentation's tab).
    - **Measured** (1920×1080, and at twice the pixels): 25–60 frames a
      second during animations.
    - **Not played yet:** videos and sounds on slides (the browser build has
      no media player), triggers, and 3D transitions (no OpenGL), which cut.
- **Screens.** `packages/core/src/screens.ts` decides where the output and
  stage display go, from the screens, the operator's screen and this
  computer's choices. The web version and the desktop app share it.
  - The web version gets the screens from the Window Management API
    (`screens.ts`), after the operator allows it, and opens the window at the
    screen's position with `#fill`. The window then asks for full screen, and
    shows "Click to fill this screen" when the browser wants a click first.
  - The desktop app gets them from Electron's `screen` module. The operator
    window passes the choice in the address (`output?screen=…`), and
    `main.ts` places the window full screen.
  - A screen is saved by its name and position, since ids change between
    sessions; a saved screen that is gone falls back to automatic.
  - Going live opens the output window if it isn't open (and the stage
    display, when asked), per computer (`outputOnLive`, `stageOnLive`). In a
    browser it opens only while the click or key that went live still counts
    (`navigator.userActivation`), since pop-ups need one: a phone remote's
    change doesn't open it.
- **Listening for verses** (docs/roadmap.md, 9; its logic drawn in docs/listener.md): Listen in the top bar hears
  the preacher and suggests the verses said or quoted, in a strip above
  Preview and Live (`operator/listening/HeardStrip.tsx`, `useListening.ts`); a
  click previews one, a double-click puts it live.
  - The speech models run natively in Presenter Companion (below), never in
    the page (0.16; from 0.10 to 0.15 they ran in the page with ONNX
    Runtime's WebAssembly or WebGPU, and natively in the desktop app). Without
    the companion running (or too old, or on an Intel Mac, where ONNX Runtime
    has no build) there's no listening: Listen is disabled and says why
    (`useListening.ts unavailable`, looked for when the window comes back and
    every 20 s), as Settings, Listening does; the companion going away
    mid-service stops listening, with the reason in the Heard strip.
  - The microphone is in a hidden frame, `listen.html` (`src/listen/main.ts`),
    with a worker a model (`worker.ts`; two for "Both"): an AudioWorklet hands
    each the microphone's sound, at 16 kHz, in tenths of a second. The worker
    cuts it and asks the companion to read it (below).
  - The models (`listen.json`): Meta's Omnilingual ASR, CTC, v2, int8, 300M
    and 1B; and NVIDIA's Nemotron Streaming English (below). Omnilingual hears
    1,600 languages, Cebuano and English mixed. "Both" (`protocol.ts BOTH`,
    a choice made of two catalog models, `parts`) is the 1B and Nemotron
    listening together: a worker each, the first to suggest a verse showing it. (Whisper was a choice from 0.10 to 0.14, through
    Transformers.js; retired in 0.15: Nemotron does English better, streaming,
    and Whisper has no Cebuano.) Each model's files are pinned by SHA-256; `tools/dev/listen-files.mjs
    [id|all]` puts them in `.cache/listen/<folder>/`, the dev and test servers
    serve them from there by name, `tools/release/deploy.sh` puts them on the site at
    `listen/<folder>/`, and the companion downloads them from there once and
    keeps them in its user data (`listen/`). What a browser or the desktop app
    kept before 0.16 (the worker's cache `listen-model`, Transformers.js's,
    the desktop app's `listen/` folder) is deleted.
  - A streaming model (`transducer.ts`; NVIDIA's Nemotron Speech Streaming
    English 0.6B, sherpa-onnx's int8 exports, 560 ms chunks; since 0.20 also
    1120, 160 and 80 ms, each its own catalog model, `nemotron-en-<ms>`, the
    same decoder and joiner with its own encoder and `stream` window and
    shift, read from the encoder's metadata: 121/112, 25/16, 17/8 frames
    against 65/56. On an M4, natively, 7.7%, 13.6%, 25% and 63% of the time
    for 1120, 560, 160 and 80 ms; on the English key 20, 22, 22 and 22 of 23
    verses, the Bisaya 7, 8, 7 and 7 of 8): the worker gives
    it the sound a tenth of a second at a time, with no pieces and no early
    readings, and it keeps its encoder's caches and its decoder's LSTM state
    between chunks (cache-aware FastConformer RNN-T, greedy). Since 0.21 two
    lighter ones of the same kind, the "light" `group`: NeMo's FastConformer
    hybrid streaming 114M at 480 ms (`fastconformer-480`; 80 mel bins, the
    `stream`'s `mels`) and Parakeet Realtime EOU 120M at 160 ms
    (`parakeet-eou-120m`), whose end-of-speech token (`stream.eou`) ends the
    sentence and starts the model over, caches and decoder (carried on, it
    hears nothing more); both made int8 here from sherpa-onnx's exports and
    served from the site. Its features are
    kaldi-native-fbank's as sherpa-onnx sets them for NeMo models (128
    librosa mel bins, Hann window, pre-emphasis, reflected edges); its text
    matches sherpa-onnx's (98.4% of words on three minutes of a sermon, the
    rest at sentence breaks). A sentence ends at a pause (0.6 s after words)
    or at 15 s; only its words start over there, the model goes on hearing as
    it was (since 0.17.1: started over cold, as sherpa-onnx does at an
    endpoint, it lost the next sentence's first words when the speaker went
    straight on, 13.5% of words wrong on a sermon's first 15 minutes where
    going on gets 3.5%). Of a sentence still going on, suggestions come only from
    `speech.ts heldBack`: all but its last word, and no number that may still
    grow ("Matthew six thirty"… three). The class runs in the companion and in
    `tools/dev/listen.mjs` (onnxruntime-node: about 0.08 s a second of speech on
    an M4; in a page it was 0.35).
  - Presenter Companion runs the models, for the website and the desktop app
    alike: `apps/companion/listen.ts`, a utility process a model
    (`listen-worker.ts`, ONNX Runtime for Node, 8-bit on the processor;
    DirectML on Windows for Omnilingual), importing the same `speech.ts` and
    `transducer.ts` as the page, from `@presenter/listen` (bundled into the
    packaged app). Its WebSocket takes `listen-load`
    (the files from `base`, the page's site, else this site's; each checked
    against the companion's own catalog's SHA-256; `listen-progress` events),
    `listen-read` (a piece; its words with their times), `listen-stream` (a
    tenth of a second; what was heard of the sentence going on),
    `listen-restart` and `listen-time`, the sound as the binary message
    after. Its status says which models it runs (`listening`), which of them
    it has downloaded already (`downloaded`, 0.20: each file's checked marker
    and size; Settings marks those, and its button reads Load and check), and
    the computer's memory and cores. While models are loaded, macOS isn't let to
    nap it. A model stays loaded while a page that loaded it is connected
    (however quiet the room); the page lets go of its connections a few
    seconds after Stop, and the model goes 15 minutes later, unused. Timing
    a streaming model (`listen-time`) uses a transducer of its own, leaving
    a stream going on as it is. On an M4: the 1B 0.12 s
    a second of speech, Nemotron 0.08, with the page's round trips (a
    millisecond). The workers' requests (`companion` messages) go through the
    frame to the operator window (`useListening.ts`), which holds a
    connection a model, so a 1B piece never holds up Nemotron's chunks.
  - The worker cuts the sound into pieces at the speaker's pauses
    (`speech.ts Pieces`) and reads each piece when it ends (`final`). While a
    piece goes on, it reads it early, about every 1.5 s when there's time,
    word by word (LocalAgreement, as whisper_streaming does it): words two
    readings in a row agree on are settled, and an Omnilingual reading starts
    a second before the last settled word (its words come with when they were
    said), never more sound than fits the time between readings, so streaming
    costs the same however long the piece. Early, only settled words make
    suggestions; the strip shows the rest too. A piece read
    too late (30 s) is skipped and the strip says "Falling behind".
  - The system check (`listen/check.ts`, Settings, Listening, "Check this
    computer"): this computer's memory and cores (the companion's status),
    the models the companion runs, and its speed, the 300M timing 8 s of
    sound in the companion against an M4's ("Download and check" times the
    model chosen too). Each model's cost on the M4 (`listen.json m4`) scaled
    by that, or the speed seen while listening (`listenMeasured`; "Both", its
    two added up), gives each choice a verdict: recommended (the largest that
    hears Cebuano and keeps up within a second or two: "Both" on a fast
    computer), works, too slow, not enough memory, not here (and why).
  - Text to suggestions is core's: `findSpoken` (`spoken.ts`) for references
    said, `VerseIndex` (`quoted.ts`) for verses quoted, by runs of three words
    (indexed for every Bible in the library when listening starts: about 0.4 s
    and 50 MB a Bible), and `Hearing` (`hearing.ts`) for the stream: a piece
    read with the one before, the passage being read for "verse eighteen"
    (the one live, for as long as it's live; one named or quoted since, for
    twenty minutes: a chapter named may have its verse said a while later,
    and autopilot never shows a chapter; a quote alone doesn't take the live
    passage's place), nothing suggested twice in half a minute, nor in two
    minutes while it's the last verse suggested (once another came since, it
    may be off the screen: since 0.21.1). "Verse twelve of chapter two" is
    that chapter's. `passageRef` writes a suggestion as the reference a scripture
    item takes.
  - Settings, Listening (this computer): the microphone, the Bible
    suggestions are in, the model (`listenDevice`, `listenBible`,
    `listenModel`), and the check's findings (`listenCheck`).
  - Autopilot (`operator/listening/autopilot.ts` decides, `useAutopilot.ts`
    runs it in the operator window; `listenAutopilot`): each new suggestion of
    a verse said (or quoted, when asked; never a chapter) waits `wait`
    seconds, replaced by any newer one meanwhile, then goes to Preview or the
    output.
    To the output, it waits until the verse there has been up `hold`
    seconds, and is dropped when a song, presentation or anything else is on
    the output unless `interrupt`, or when that verse is already there. The
    Heard strip shows the pending verse with a countdown and Cancel, and an
    Autopilot switch. Pewbeam's auto mode works the same way (a cooldown, a
    minimum time on screen); SmartVerses only shows what the operator
    approves.
  - Following the reading (core's `following.ts`, run by `useAutopilot.ts`
    with every reading of every model, `Listening.onWords`): a passage of
    several verses where autopilot shows verses (put there by it, or by the
    operator) has its slide moved to each verse as the preacher begins it.
    Matched against that passage's verses alone (in every Bible of the
    library, as the preacher may read another than the screen shows), only
    forward, a verse at a time: three words in a row (or two long ones) found
    in the next verse and not in the one being read, nor in the one before
    (its ending, heard again as the piece grows: 2 Samuel 23:1 ends "of
    Israel, said", verse 3 begins "The God of Israel said"), words a letter
    off counting. It follows while the verse being read is heard (within 20 s of
    it, or of the passage going up); after that (the sermon went on), only
    that verse heard again takes it up. A verse of the passage said ("verse
    two") goes straight to its slide, back too; verses of it quoted are left
    to the follower, and nothing replaces the passage meanwhile. Ahead
    (autopilot's `ahead`, on unless turned off): the verse being read heard to
    its last words (words the verse before hasn't, there only in it) moves it
    on too, once words of it were heard in an earlier reading since it came
    up, so the next verse is up as it begins (0.18: 1.7 s before to 0.7 s after
    on the same reading, where it was 0.7–2.5 s after). On "Partakers
    of the Divine Nature" (my3bc.com, 2 Peter 1:1-4 read straight through)
    each verse was up 0.7–2.5 s after it began (the 1B and Nemotron
    together), where quotes had been 6–10 s late, out of order or missing.
    Read on past it (0.21.1; a single verse is followed too): the verses
    after the passage in its chapter (core's `versesAfter`, three) are
    matched as well, `Following`'s `named` the passage's own; only the next
    verse's own words move it there, never ahead (after the verses named, the
    preaching usually begins). `useAutopilot` then puts the passage up again
    to that verse, on its last slide ("1 Peter 2:11" read on to 12: "1 Peter
    2:11-12"), and follows that.
  - `node tools/dev/listen.mjs <recording> --stream --follow "<passage>"
    [--follow-key <json>]` follows a passage as the app would, and with each
    verse's start times says how late each move was. `--autopilot`
    (`--quotes`) prints what autopilot puts on the screen, and when, from its
    suggestions and following what it shows; `--save <file.jsonl>` keeps what
    the model heard, as it came, for `--events <file.jsonl>` to replay with
    this tree's rules, without the model.
  - `node tools/dev/listen.mjs <recording> --stream [--key <key.json>]` hears it
    as the app does while the speaker speaks (the early readings, at the
    model's speed in the companion, `--pace` otherwise) and says how soon each
    reference was suggested and whether autopilot had it up in time;
    `--early` prints each early reading.
  - `node tools/dev/listen.mjs <recording> [--model <id>]` runs a recording
    through the same steps, natively (onnxruntime-node), for trying a church's sermons and comparing models.
    `--replay <its output>` hears the transcript again without the model (for
    changes to `spoken.ts`, `quoted.ts`, `hearing.ts`); `--key <key.json>`
    scores the suggestions against an answer key: references to show found
    and missed, suggestions the key hasn't. `tools/dev/listen-key.mjs <recording>`
    makes the key: Gemini (3.8 Flash, through the Antigravity CLI, `agy`)
    listens to the recording in 10.5-minute parts, each told where the last
    left off, and lists every reference with its time, kind (said in full, in
    part, read, quoted, alluded to, a book named) and whether an operator would
    show it. The recording goes to Google, so only sermons that may be shared;
    keys and recordings stay out of git. `tools/dev/sound.mjs` reads and writes
    the sound for both.
  - The desktop app asks macOS for the microphone
    (`NSMicrophoneUsageDescription`, `systemPreferences.askForMediaAccess`).
- **The default Bible** (`Settings.bibleId`, synced; `op.defaultBible`): the
  one chosen while it's there, else the first by abbreviation. The Scripture
  tab opens on it (until another is picked there), the document dialog
  (`DocumentSlides.tsx`) starts on it, and listening suggests in it unless
  the computer chose its own (`listenBible`). Deleting it clears the setting.
- **Live's tabs** (`core/liveTabs.ts`, `operator/live/LiveTabStrip.tsx`): each
  kind of thing that goes live has a tab, Words (songs and verses; apart as
  Songs and Bible in Settings, `liveTabs`, synced), Presentations and Media,
  which keeps its last item and slide. Going live puts the item in its tab and
  that tab on the output; the others stay as they were. Back (Backspace, the
  Live bar's ↶, the phone remote's Back) puts the tab on the output before
  back there; 1, 2, 3 (4) pick one; a tab's × empties it. The tabs are kept
  most recent first (`recent`), so closing one, or Take off, leaves Back the
  one before. The strip shows when there is more than one tab to switch
  between.
  - The Presentations tab's PowerPoint slideshow is kept while another tab is
    on the output (`LiveState.held`, before `showNext`): the output keeps its
    layer, PowerPoint stays at its slide and click, and coming back is
    `goTo` the same slide, which does nothing, so no click is lost, on a Mac
    too. One deck is kept so: another deck in that tab's history reopens at
    its slide. The tab says the click its slideshow had played (BusMessage
    `show` `click`).
  - An answer from the output for a presentation no longer on the output (its
    tab left meanwhile) moves nothing, and the operator's wait for a click's
    answer moves Live only if that presentation is still there.
  - A video (the output's own, not another site's player) goes on where it was
    when Live comes back to its tab (`LiveState.resume`, `ResumeVideoContext`);
    taken live again, it starts from its beginning.
- **Live, emptied.** The Live bar's Take off (✕) empties Live: the output
  shows nothing, without showing something else first. Deleting what is live
  (or the picture behind it) asks, saying it is live, and takes it off.
  Closing the tab or the browser while something is live, or the output
  window is open, asks first (the browser's "Leave site?", from
  `beforeunload`); the desktop app shows its own question on Electron's
  `will-prevent-unload`.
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

## server

`apps/server` is TypeScript with no dependencies beyond Node 24 and the
shared `@presenter/protocol`. It runs as TypeScript in development
(`npm run server`; Node strips the types) and is bundled into plain
JavaScript for deploying (`npm run build -w @presenter/server`: `dist/server.js`
and `dist/ai-helper.mjs`, which `tools/release/deploy.sh` copies).

```mermaid
flowchart LR
  main[src/main.ts<br/>command line] --> api[src/api/index.ts<br/>route table]
  api --> routes[src/api/routes/*<br/>account, sync, files,<br/>links, ai, songs, remote]
  routes --> accounts[src/accounts.ts]
  routes --> files[src/files.ts]
  routes --> links[src/links.ts<br/>public fetch, oEmbed]
  routes --> ai[src/ai/*<br/>prompts, checks, client]
  api --> relay[src/remote-relay.ts] --> ws[src/websocket.ts]
  routes --> queries[src/api/queries.ts] --> data[src/data.ts<br/>node:sqlite]
  ai -. Unix socket .-> helper[src/ai-helper.ts<br/>on the host]
```

- `src/api/index.ts` holds the routes: the public ones (sign-in, the songs
  page's songs), then those for a signed-in account. Any other request is
  answered 401 when it isn't signed in, else 404. Handlers get an
  `ApiContext` (the data, the prepared queries, the options) and the request.
- The tests are in `test/` (vitest); the end-to-end tests run the API
  in-process (`tools/e2e/lib.mjs` `startApi`).

What it keeps and how:

- `node:sqlite` holds the accounts, sign-in tokens (stored hashed) and every
  account's records as JSON, each with the time it changed on its device and
  a sequence number.
  - The newer change wins; a delete is a record with no data.
- Files are stored once under `files/`, named by SHA-256, and checked against
  that name as they arrive. An account reads only files it has uploaded.
- Passwords are hashed with scrypt. Ten wrong passwords from one address lock
  it out for ten minutes.
- There is no sign-up: accounts are made with `node server.js add-user`
  (`node apps/server/src/main.ts add-user` in development).
- In the app, an account can change its password (`POST /api/password`, the
  current one first; wrong ones count toward the lockout) and sign out its
  other devices (`POST /api/logout-others`). Both keep the device that asked
  signed in. `GET /api/me` gives the name, when it was made and how many
  devices are signed in. User names can't be changed: a device's copy of the
  library belongs to `name@server`.
- Deleting a record never deletes a file on the server: an upload goes before
  its record, so a sweep could take a file whose record is still on its way.
  Devices free their own copy of a file once nothing names it.
- It sends `Access-Control-Allow-Origin: *`, because the desktop app calls
  from `app://presenter`. That is safe because it uses tokens in a header,
  never cookies.

## desktop

`apps/desktop/main.ts`:

- It serves `apps/web/dist` from `app://presenter/`, so both windows share one
  origin. Under `file://` they would not reliably share IndexedDB and
  BroadcastChannel.
- It catches the operator's `window.open("output")` (`/output`) and places that
  window by `screens.ts` (imported as TypeScript: Electron's Node strips the
  types; `packages/core/src/screens.ts` links to the file in core, and the
  packaged app gets a copy): full screen on its display, or a 960×540 window
  on the operator's. The stage display goes the same way.

The remote is Presenter Companion's (since 0.26; docs/remote.md):

- `apps/companion/remote.ts` listens on the local network (7700), separate
  from the companion's 127.0.0.1 server, and only relays: it serves the
  remote page the operator page gave it (its build's files, listed in
  `remote-files.json`) and passes JSON and files between each remote and the
  operator page presenting (the one with its output window open, else the
  last to claim it), without reading them. `mdns.ts` answers for
  presenter.local while it listens.
- `apps/server/remote-relay.js` does the same online, by each presenting
  computer's session id, and says whether a remote is signed in to the same
  account.
- The operator page (`operator/remote/useRemoteHost.ts`) holds both, decides
  who's in (pairing codes in the QR code, device tokens kept as hashes in the
  account's settings, a sign-in to the same account), tells each remote the
  state (the panels' slides only when they change), answers what it asks (the
  library, a search, a file), and carries out commands, refusing one based on
  what has changed since. The remote page (`src/remote/`) draws the slides
  itself, with SlideView, its pictures from the operator page.

`PRESENTER_TEST`, `PRESENTER_USER_DATA`, `PRESENTER_REMOTE_PORT` and
`PRESENTER_REMOTE_HOST` let the e2e tests run hidden and muted, in a
throwaway profile, with the remote on a free localhost port.

It carries Presenter Companion and installs it (`companion-install.ts`):

- The companion is an app of its own (below), so a website asking for it
  never opens the desktop app. The desktop app's pages reach it as the
  website's do (`app://presenter` is an allowed origin), on its port.
- It carries it as an archive and its version in its Resources
  (`Presenter Companion.zip`, `companion-version.txt`), never as an app inside
  its own: the system would take that one for the companion and could start
  it for a `presenter-companion://` link.
- At each start, packaged: where there is none it installs it (a Mac:
  beside the desktop app in Applications, or `~/Applications` when that can't
  be written to; Windows: `%LOCALAPPDATA%\Programs\Presenter Companion`).
  An older one is stopped (`/status` gives its `pid`) and replaced where it
  is; one as new or newer is left alone. Then it is started (a Mac:
  `open -g`, so it takes no focus). Unpacked without the download's
  quarantine: the user let the desktop app in, and it is part of it.
- The desktop app of before 0.5 was the companion: started with
  `--companion` by a launch agent, answering `presenter://`. 0.5 lets that go
  (`forgetBeingTheCompanion`): the agent if it still starts this app (the
  companion writes its own under the same label), Windows's login item and
  `presenter` link. If 0.4 still runs in the background, it holds the single
  instance lock: 0.5 sees it on the companion's port (`app: "Presenter"`),
  stops it and starts itself again.
- The Mac's record of older copies of the desktop app, or ones on a disk
  image, is let go (`housekeeping.ts forgetStaleCopies`).
- `PRESENTER_COMPANION_HOME` (the packaged app's test) installs it in a
  folder of the test's own, and starts it with the test's port and profile
  and no login item; the test lets go of the system's record afterwards.

## companion

`apps/companion` is Presenter Companion: a small Electron app with no window
and no dock icon (`LSUIElement`), in the menu bar or the tray. It runs the
server (`companion.ts`, port 47320, origins checked) and drives PowerPoint
and Word (`powerpoint.ts`, `editing.ts`, `capture.ts`, the Swift helper in
`native/`).

- The website starts it with `presenter-companion://start`, which only it
  answers (bundle id `io.github.japhethlg.presenter.companion`). The desktop
  app starts it itself.
- Each start it puts itself in order (`housekeeping.ts`):
  - its launch agent (a Mac; the label the 0.4 desktop app used, so it
    replaces that one) or login item (Windows) points at this copy: written
    only when it doesn't, after `launchctl bootout` of the loaded one;
  - the Mac's record of copies gone, on a disk image, translocated or older
    is let go, never this one nor one as new or newer; Windows's
    `presenter-companion` link is this copy's;
  - the companion of before 0.5 (the desktop app) holding its port is
    stopped.
- Opened from its disk image, it offers to move itself to Applications; from
  there it does none of the above.
- Its menu: starting with the computer, and "Hide PowerPoint on an unseen
  screen". Its markers (`login-off`, `hidden-screen-off`) are in its own
  profile.
- `PRESENTER_COMPANION_PORT`, `PRESENTER_COMPANION_USER_DATA` (never the
  desktop app's profile, whose single instance lock it would share) and
  `PRESENTER_TEST` (no menu bar icon, no login item, nothing of the system's
  touched) are for the tests (`tools/e2e/companion.mjs`).
  `PRESENTER_COMPANION_TRACE` (a file) has it write there what it is asked,
  what it asks Office, and what fails; the desktop app passes it on.
  `PRESENTER_COMPANION_NO_OFFICE=1` has it leave PowerPoint and Word alone, as
  if absent: the desktop app's tests on a Mac pass it on, so they never drive
  the Office apps of whoever runs them (the Windows tests drive Office on
  purpose, in their VM).
- The packaged apps are built in `release/apps.noindex/` (the `.dmg` and
  `.zip` files beside it in `release/`): Spotlight skips a folder named
  `.noindex`, and would otherwise register each build it found again. They are
  also unregistered after packaging and their tests (`lib.mjs
  unregisterBuilds`), so a link on the build machine doesn't start them.
- **Windows** (`windows.ts`, `windows/office-host.ps1`, `windows/capture.ps1`,
  in the app's Resources outside its archive): PowerPoint and Word through
  their COM objects, from one PowerShell kept running, as the signed-in
  user. Commands are JSON lines; files are found by their full path in the
  companion's folder (`%LOCALAPPDATA%\Presenter Companion\Office`), never by
  name. The C# both scripts need is compiled once by PowerShell's `Add-Type`
  and kept in the companion's cache (nothing to install). A COM message filter
  waits out PowerPoint's and Word's busy moments (up to 30 s) instead of
  failing ("Call was rejected by callee").
  - A slideshow runs "browsed by an individual" without its scrollbar, in a
    window sized for a 1920×1080 slide (DPI-aware: in pixels), placed left of
    every screen and out of the taskbar and Alt+Tab (a tool window): nobody
    sees it, and the pointer can't reach it. No unseen screen is needed: unlike
    macOS, Windows lets a window be wholly off the screens.
  - Its pictures: `capture.ps1`, `PrintWindow` with
    `PW_RENDERFULLCONTENT` (PowerPoint's DirectX drawing too), off-screen and
    without the pointer, JPEGs as `capture-window` sends them, only when they
    change: 25 a second during a transition (the test VM, x64 under
    emulation on ARM).
  - PowerPoint goes to a slide during a show (`GotoSlide`): a slide chosen in
    Live is gone to in the same show, and Previous goes back past it
    (`seek` in the show's answer). It also says its clicks (`click`,
    `clicks`).
  - Editing: the file opens in front in a window of its own; Done closes it
    as its window's close would (the app asks about changes not saved).
  - PowerPoint or Word quits (when the companion started it and nothing is
    left open in it) after the command that closed the last file, once the
    script holds nothing of it (else it keeps running), and is waited for: a
    file opened in it while it still quits would go with it. A presentation
    is got again after its show ends (what was got of it no longer answers).
  - The desktop app installs the companion into
    `%LOCALAPPDATA%\Programs\Presenter Companion` (Windows's `tar` unpacks it),
    with its version in `version.txt`; the companion's login item (the Run
    key) and `presenter-companion` link point at the copy running.
  - Tested in a Parallels VM (`tools/e2e/windows/run.sh`): Office there must
    be activated and its license accepted, or its first-run dialogs block
    PowerPoint. A failed or stalled desktop test leaves in `.cache/win/out`
    pictures of the app's windows, the app's console and the slideshow's
    messages (`desktop-app.log`), Chromium's log, and the companion's trace.

## updates

`packages/electron-common/src/updates.ts`, shared by both apps (the desktop app links it, as
it does `housekeeping.ts`):

- **What's new:** `download/latest.json` on the site (`tools/release/deploy.sh`) names
  each app's file for each computer and, under `files`, its SHA-256 and size.
  Each app looks at it 30–60 s after it starts and every 4 hours
  (`PRESENTER_UPDATE_URL` points the tests at a site of their own).
- **Signed alike:** every Mac build is signed with one certificate
  ([signing.md](signing.md)), so macOS keeps what it allowed the app (screen
  recording) across an update.
- **Staged:** a newer version is downloaded to the temp folder, checked
  against its SHA-256 and size, and unpacked beside the app as a hidden
  sibling (`.Presenter Companion-update.app`, `.Presenter-win32-x64-update`):
  from its disk image on a Mac (`hdiutil attach`, `ditto`), its zip on Windows
  (`tar`). The companion's gets its `version.txt`. A copy that runs from its
  disk image, that macOS moved aside, or whose folder can't be written to is
  only told of it (`manual`).
- **Put in place as the app quits** (`swapOnExit`, on `will-quit`): a script
  waits for the app's process to end, moves the app aside (`.old-<pid>`), the
  staged one into its place, removes the old one, and starts it again when
  asked (`open`, carrying the app's `PRESENTER_*` settings; `Start-Process`).
  If the new one can't go in, the old one is put back.
  - On Windows the script is started by Windows itself (WMI's
    `Win32_Process.Create`): Electron's job ends every process the app started
    as it quits, detached or not. It moves the app's folder again for up to
    15 s while its helper processes let go of its files.
  - The script runs without `ELECTRON_RUN_AS_NODE` (set for processes Electron
    starts): with it, the app started again would run as plain Node, and exit.
  - It says what it did in the temp folder: `presenter-update-companion.log`,
    `presenter-update-desktop.log`.
- **When:** the desktop app's operator window offers Restart to update
  (`presenterDesktop.updates`, the top bar's update button); a quit puts it
  in anyway. The companion restarts into it by itself when no page is
  connected (`busy()`), and from its menu.
- **Asked to look** (0.19): `check()` answers once the site's latest.json is
  read, not after the download: `current` (with the site's version),
  `downloading`, `ready` (staged already), `manual`, or `error` (why it
  couldn't look; an update staged before stays staged, to restart into). Asked
  again while it downloads, the same answer. The desktop app's Settings,
  Updates (`presenterDesktop.updates.check` and `version`; `unavailable`, with
  why, for a copy that doesn't update itself), and the companion's menu, Check
  for Updates…, which says what it found in a dialog.
- While an update is put in place, a marker beside the app
  (`<app>.updating`) says so: the desktop app waits on it (`updateSettled`)
  before it installs or starts the companion, which may be updating itself at
  the same moment. One older than 2 minutes is stale. Each start sweeps what an
  earlier update left beside it.
- The version is the app's own (`app.getVersion()`: its package.json, in its
  archive), not a Mac's Info.plist.
- Tested by `tools/e2e/update.mjs` (Mac) and `tools/e2e/windows/update.mjs`
  (in `run.sh`): an install of each packaged app, a "newer" one (99.0.0) on a
  site of the test's own, and the app coming back as it.

Shells started from VS Code inherit `ELECTRON_RUN_AS_NODE`, which turns
Electron into plain Node; `npm run desktop` unsets it.
