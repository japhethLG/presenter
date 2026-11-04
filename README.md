# EasyWorship port

A worship presentation app with EasyWorship 8's core features: songs,
scripture, media, a service schedule, and preview, live and output screens.
It runs in the browser and as an Electron desktop app, and it imports
EasyWorship's own data.

- [docs/plan.md](docs/plan.md): decisions and phases.
- [docs/features.md](docs/features.md): what EasyWorship does, and which
  phase ports each feature.
- [docs/formats.md](docs/formats.md): EasyWorship 8's file and database
  formats, with how each fact was established.

- [docs/architecture.md](docs/architecture.md): how the code is laid out.
- [docs/styling.md](docs/styling.md): Tailwind, the design tokens and the
  component library, and how to check that a change leaves the UI as it was.
- [docs/refactor-plan.md](docs/refactor-plan.md): the November 2026
  restructuring (TypeScript everywhere, shared packages, Tailwind).
- [docs/ui-plan.md](docs/ui-plan.md): the planned revamp of the operator
  window.
- [docs/signing.md](docs/signing.md): the certificate the Mac apps are signed
  with, where its key is kept, and how to use it on another Mac.
- [docs/roadmap.md](docs/roadmap.md): features to explore next, researched
  and ranked, with the decisions they need.

## Running it

```bash
npm install
npm run server       # the sync server on :8790, data in apps/server/data (for npm run dev)
npm run dev          # the web app at http://localhost:5173 (open the output window from the toolbar)
npm run desktop      # the Electron app; output goes full screen on a second display
```

The web version keeps its library on the sync server, under an account, and
a copy in the browser. To make an account for `npm run dev`, run
`DATA_DIR=apps/server/data node apps/server/src/main.ts add-user <name>`. It
prints a password, which its user can change in **Settings → Account**.

Without internet, the web version keeps working: it keeps an offline copy of
itself and of the library. Once opened, it opens again without internet, and
so do the output and stage windows.
- In Chrome or Edge, install it (the install button in the address bar). It
  then opens in its own window, like an app.
- On a Mac with Safari, use **File → Add to Dock**. Safari clears a site's data
  after seven days without a visit, but not an app added to the Dock.
- A new version is fetched in the background. **Update ready** in the top bar
  loads it when you choose; it never reloads by itself during a service.

The desktop app keeps its library to itself. **Sync** in its top bar signs it
in to an account on a server, to share the library with the web version and
other computers.

The repository is npm workspaces (docs/architecture.md):

```
apps/web         the operator console, output, stage display, phone remote, songs page (React, Vite, Tailwind)
apps/desktop     the Electron app
apps/companion   Presenter Companion, the background app for PowerPoint, Word, listening and the LAN remote
apps/server      the sync server (Node, node:sqlite)
packages/core    the data model and EasyWorship importers
packages/protocol  what the apps say to each other (store names, the remote's messages)
packages/listen  speech decoding and the models' catalogue, shared by the web app and the companion
packages/electron-common  the Electron apps' housekeeping and updates
tools/e2e        end-to-end tests; tools/release builds, signs and deploys; tools/dev fetches test files
```

Everything is TypeScript; Node and Electron run it as it is in development,
and the release bundles it. All the packages share one version:
`npm run set-version -- <version>` sets it.

To build the installable Mac apps, run `npm run release`. It writes
Presenter Companion (`release/PresenterCompanion-<version>-arm64.dmg`), the
small background app the website uses for PowerPoint and Word, and the
desktop app (`release/Presenter-<version>-arm64.dmg`), which carries the
companion and installs it. Then it runs the tests on both packaged apps.

The apps are signed with a certificate of our own ("Presenter Developer",
self-signed, in the build Mac's keychain; ad hoc on a Mac without it), not an
Apple developer ID, so another Mac asks before opening a downloaded copy:
right-click it, choose Open, and confirm once. One certificate for every
version keeps what macOS has allowed the apps (recording the screen) from one
version to the next. The certificate and its private key are kept in
`~/.config/presenter-signing` and in the project's `signing/` folder (never in
git). To build on another Mac, put it in that Mac's keychain once:
`security import signing/identity.p12 -k ~/Library/Keychains/login.keychain-db -P "$(cat signing/p12.pass)" -T /usr/bin/codesign`.
Lose it, and the next version is signed differently: macOS asks for screen
recording once more. All of it: [docs/signing.md](docs/signing.md).

Updates (desktop app and Presenter Companion, 0.8 and later): each looks at
the website's newest version when it starts and every 4 hours, downloads a
newer one in the background, checks it against the SHA-256 the site gives,
and unpacks it beside itself.
- The desktop app shows **Restart to update** in its top bar (it asks first if
  something is live); quitting puts the update in too.
- Presenter Companion puts it in by itself while no page uses it (between
  services); its menu has **Restart to update** too.
- A copy that can't replace itself (run from its disk image, or a folder it
  can't write to) says a newer version is out, to download by hand.
- Either can be asked to look now (0.19 and later): the desktop app in
  **Settings → Updates** (**Check for updates**), Presenter Companion with
  **Check for Updates…** in its menu. The answer comes once the website is
  asked; a newer version downloads in the background, then offers **Restart to
  update** as above.

Other computers:
- `npm run release:all` also builds the Windows apps,
  `release/PresenterCompanion-<version>-win32-x64.zip` and
  `release/Presenter-<version>-win32-x64.zip`: unzip one anywhere and run
  its `.exe`. It is not signed, so Windows SmartScreen warns the first
  time: **More info**, then **Run anyway**.
- `tools/e2e/windows/run.sh` builds the Windows apps and tests them with
  real PowerPoint and Word, in a Parallels VM ("Windows 11", or
  `E2E_WINDOWS_VM`) with Office installed and activated (its license accepted) and a user signed in.
- `node tools/release/package-desktop.mjs darwin-x64` builds the Intel Mac apps,
  `release/PresenterCompanion-<version>-x64.dmg` and `release/Presenter-<version>-x64.dmg`. To test it on an Apple Silicon Mac
  (under Rosetta), run
  `E2E_APP="release/apps.noindex/Presenter-darwin-x64/Presenter.app" node tools/e2e/desktop.mjs`.

Presenter Companion runs from the repository with `npm run companion`. On a
Mac it plays PowerPoint slideshows into the output through a small helper,
`capture-window`. A Mac build makes it; for `npm run companion`, build it once
with `tools/release/build-capture.sh` (it needs Apple's Command Line Tools:
`xcode-select --install`). The companion asks once for permission to record
the screen.

If npm's install-script policy skipped Electron's binary download,
`npm run desktop` fails with Electron missing. Fetch the binary with
`node node_modules/electron/install.js`.

Import EasyWorship data from the main menu (☰, top left), or from the
buttons an empty library shows:

- **Import files…** takes an `.ewpck` package (its songs, themes and media),
  Bibles (EasyWorship `.ewb`, or free Bibles in Zefania XML, `.xml`),
  PowerPoint `.pptx` files (as presentations), pictures and videos, and Word
  (`.docx`) or PDF documents (below).
- **Import profile folder…** takes a whole EasyWorship profile. On a Mac it is
  `/Users/Shared/Softouch/Easyworship/Default`.

The demo package and three Bibles are in `reference/extract/plugins/` after
running `tools/re/extract.sh`.

Keyboard in the operator window:

| Keys               | Action                                     |
| ------------------ | ------------------------------------------ |
| → ↓ Space PageDown | next slide                                 |
| ← ↑ PageUp         | previous slide                             |
| Enter              | take the preview live                      |
| B / C / L          | Black / Clear (text) / Logo                |
| Backspace          | back to Live's tab on the output before    |
| 1 / 2 / 3          | Live's tabs: Words / Presentations / Media |
| ?                  | the list of shortcuts                      |
| ⌘S / Ctrl+S        | save, in the song or theme editor          |

The shortcuts work everywhere, the editors included, except while typing in
a field.

The window: the schedule on the left, Preview and Live in the middle and on
the right, the library underneath. Drag the dividers to resize them. Black,
Clear, Logo and the transition sit under the Live monitor. The song and theme
editors open in the library's place, so Live stays in view.

Live's tabs: songs and verses (**Words**), **Presentations** and **Media**
each have a tab in Live, which keeps what it showed last and where. A verse
shown in the middle of the sermon goes in Words; the sermon's slides wait in
Presentations at their slide, its PowerPoint show at its click. **Back**
(Backspace, or ↶ under Live) returns to the tab on the output before, as it
was left; 1, 2, 3 pick a tab, and a tab's × closes it. Settings → Live's tabs
can give songs and verses a tab each. The History panel lists everything in
one list, or **By tab**.

**Listen** (in the top bar) hears the preacher and suggests the verses said
("John three sixteen", "Juan tres bersikulo disisais") or quoted without their
reference, in a strip above Preview and Live. Click a suggestion to preview
it, double-click to put it live: nothing goes live by itself. "Verse
eighteen" on its own is of the passage last named, quoted or shown. Words
show as they're heard, a second or two behind the preacher. It all happens on
this computer: the sound never leaves it.

Settings → Listening chooses the microphone (the sound board's feed is best),
the Bible, and the speech model. The speech models run in **Presenter
Companion** on the same computer (the desktop app starts it; for the website,
Settings → Companion app), natively and much faster than a web page could:
without it running, Listen is disabled and says why, and if it stops during a
service, listening stops and the Heard strip says so. **Check this computer**
times it and says which models keep up here:
- Meta's Omnilingual 300M and 1B hear English, Cebuano and 1,600 other
  languages, mixed. The 1B (about 1 GB) is better at both; the 300M (330 MB)
  is for slower computers.
- NVIDIA's Nemotron Streaming (English) truly streams: each word as it's said,
  nothing read twice, so verses read aloud reach the screen while they're
  still being read. English only (references said in English inside Cebuano
  preaching mostly come through); about 660 MB; NVIDIA's Open Model License.
  It comes in four versions by how much sound it reads at a time (0.20):
  560 ms, the balance; 1120 ms, about half the work, each word later and a
  few verses fewer; 160 ms, each word a little sooner for about twice the
  work; 80 ms, no sooner than 160 ms on our sermons, for about five times.
  The model list groups them (Omnilingual, Nemotron, Light, Together) and
  marks those Presenter Companion has downloaded already.
- **Light** (0.21, English, streaming; about 140 MB each), to try on slower
  computers: NVIDIA's FastConformer 114M (480 ms; CC BY 4.0, by NVIDIA), a
  quarter of Nemotron's work for about twice the misheard words, and
  Parakeet Realtime 120M (160 ms; NVIDIA's Open Model License), about
  Nemotron's work, a few more misheard words.
- **The 1B and Nemotron together** (recommended on a fast computer): Nemotron
  catches English as it's said, the 1B Cebuano a moment later; the first to
  suggest a verse shows it.

A verse put up from listening (by autopilot, or a heard verse clicked) or
from the History is typed into the Scripture tab's Reference box, without
switching to it, so the verse before or after is a click away there; only a
passage the Bible has.

The Scripture tab finds verses by their words too: type words of a verse
in place of a reference ("having your conversation honest", "tal manera amo")
and it lists the verses of that Bible that have them all, the words in a row
first; accents and punctuation don't count, and the last word may be begun.
Click one to preview it, double-click to add it to the schedule, or open it
in its chapter.

**Autopilot** (Settings → Listening) shows the verses heard without a click:
on the output, or in Preview. It waits half a second first, and a reference
corrected as it's said replaces the one before at once; keeps each verse up a while (10 s)
before the next; and leaves a song or presentation on the output alone unless
told otherwise. Verses quoted count only if asked; a whole chapter never does.
The Heard strip shows the verse coming next, with Cancel, and its Autopilot
switch pauses it. When a passage of several verses is up ("Second Peter one,
verses one through four") and the preacher reads it, autopilot follows the
reading: the slide moves to the next verse as he finishes one (or, with "the
next verse as one ends" turned off, a second or two after he begins it), and
"verse three" said goes straight to that verse. When the preacher reads on
past what's up without saying so (one verse up, "let's begin with verse
eleven", then twelve read), the passage goes up again to the verse being
read ("1 Peter 2:11-12", on verse 12); only the next verse's own words do
that, never his finishing the last one. "Verse three" said alone is
of the passage on the screen, however long it has been up, or of a chapter
named since ("Romans chapter eight… verse twenty-eight"), unless he says
whose ("verse twelve of chapter two").

A model downloads (into Presenter Companion) the first time it's used.
Settings → Listening shows the model chosen with its state (Not downloaded,
Downloaded, Ready to listen: loaded in Presenter Companion, and when it was
last tested here) and its one next step: Download and test before a service,
Load and test, or Test again. To try one on a recorded sermon: `node tools/dev/listen.mjs
sermon.mp3 [--bible bible.xml] [--model omni-1b]`.

**Settings** (the gear in the top bar, or Settings… in the main menu) has
eight pages. Account, Logo, Live's tabs and Bible belong to the account, so every computer
signed in to it shares them; Listening, Appearance, Screens and Companion app belong to the computer.
- **Account:** see below.
- **Logo:** see below.
- **Live's tabs:** songs and verses together in Words, or apart (Songs, Bible).
- **Bible:** the default Bible. The Scripture tab opens on it, verses found in
  a document go in it, and listening suggests in it unless a computer chose
  another. The menu beside the Bible list (Set as default) changes it too.
- **Listening:** the microphone, the Bible suggestions are in, the speech
  model (with a check of what this computer can run), and its download.
- **Appearance:** dark, light, or matching the computer, for the operator
  window. The output and stage display don't change.
- **Screens:** where the output and the stage display open (below).
- **Companion app:** whether Presenter Companion runs here, and its downloads.

Screens: **Settings → Screens** chooses where the output and the stage display
open.
- **Automatic** puts the output on a screen other than the operator's, and the
  stage display on the next one. With two screens, the output takes the second
  and the stage display opens in a window.
- Or pick a screen by name, or **A window on this screen**.
- The choice belongs to the computer, so it is not synced.
- The desktop app opens them full screen.
- In the browser, Chrome and Edge can do it once allowed: **Find my screens**
  in Settings → Screens, or the first press of **Output** with a second screen
  connected, asks for permission. The browser may then want one click on the
  output to fill its screen; the output says so. Other browsers open a window
  to drag across and click.

Alerts and the stage display:

- **Alerts** in the toolbar shows a message band or a nursery number on the
  output. They stay on screen through Black.
- **Alerts** also sends a message to the stage display only, and starts a
  countdown there.
- **Stage** (top bar) opens the stage display for the band and the speaker:
  the live slide, the next one, a clock, the countdown, and the audience
  screen's state. In the
  desktop app it goes to a third display when there is one.

One window presents: of the operator windows open in one browser, one drives
the output (and opens it, writes the History, runs the remote). Another one
opened says **Another window is presenting**, shows what that one shows, and
has **Take over**, which carries on from what is live; closing the presenting
window hands over to the next by itself.

The remote (the website and the desktop app; docs/remote.md):

- **Remote** in the top bar turns it on for this computer. Phones, tablets and
  laptops then control the service: Live and Preview as they look, the
  schedule and the library (songs, scripture by reference or words, media,
  presentations), Previous and Next, Black, Clear, Logo, Back, Live's tabs, a
  live video's controls, alerts, and a speaker view for the stage (the live
  slide, the next one, the time, the countdown). It edits nothing.
- **On the local network first.** Presenter Companion on the presenting
  computer serves it at `http://<address>:7700` (and `presenter.local:7700`
  where devices resolve such names): scan the QR code in the Remote panel, or
  open that address on the device and type the 6-digit code the panel shows
  (each good for ten minutes; five wrong ones from a device shut it out for
  five). The device is paired, and stays so; the panel lists paired devices,
  each with **Remove**.
- **Online when the local network isn't possible** (Wi-Fi that keeps devices
  apart, a firewall): the panel's second QR code goes through the account's
  server. A device that came in on the local network switches online by itself
  when it loses it, and back when it returns. Signed in to the church's
  account on that browser, the website's `/remote` needs no pairing.
- One window presents per browser (another says so, with **Take over**), and
  per computer the companion relays to the one with the output window open.
- The port is 7700; `PRESENTER_REMOTE_PORT` changes it.

Themes: in the Themes tab, use **New song theme** or **New scripture
theme**, or a theme's menu (⋯): **Edit**, **Duplicate** or **Delete**. Set its background, where the
text goes and how it looks, and the credit strip; the preview updates as you
go. A picture or video background is chosen from the library, or added from
the computer right there. The built-in Default themes can be copied but not changed.

Pictures and videos: the Media tab's **Add pictures and videos…**, files
dropped on the tab, or **Import files…** add them (JPEG, PNG, GIF, WebP, SVG,
MP4, WebM, MOV; up to 1 GB each). A name already used by another file gets a
number. A card's menu (⋯) sets it as the logo, starts a song or scripture
theme with it as the background, or deletes it.

Plan from a sermon (AI): **Plan from a sermon…** in the main menu, in the
operator window and the planner.
1. Choose the sermon's file (Word, PDF or text), or paste it, and the Bible to
   read from.
2. The Bible references are found in it without AI. Claude then suggests
   slides of the sermon's main points, songs from the library that fit (with
   when and why), and passages it cites.
3. Untick what you don't want, then **Make a new schedule** (in a service's
   order: opening songs, the readings, the sermon's slides, response and
   closing songs) or **Add to this schedule**.

Nothing is added until you choose. The sermon's text is sent to Claude. For
now the server uses the Claude Code CLI signed in on clawd. This is for
testing: Anthropic's terms don't allow a Pro or Max plan to serve other
people's requests, so it moves to an API key before others use it. There are
at most 20 plans per account a day.

Links to videos and pages: the Media tab's **Add a link…**.
- A picture or video file (an address ending in .jpg, .mp4…) is downloaded
  into the library through the server, so it plays without the internet.
- A video on YouTube, Facebook, Vimeo, Dailymotion, TikTok or Google Drive,
  or any other page, is kept under **Links**. On the output, the site's own
  player plays it (it needs the internet at church). Preview and Live show a
  still picture.
- A live video has its controls over the Live monitor: play and pause, back
  to the start, where it is (drag to seek) and how long it is, and its sound.
  That's so for the library's own videos and for YouTube and Vimeo ones; the
  output says where the video is, and Live's monitor follows it. Other sites'
  players can only be shown and taken off. A library video plays with sound
  where the browser allows it (the desktop app always does; a browser's
  output window once it has been clicked), else muted, and the sound button
  says so. Clear keeps a video on screen, and Black takes it off.
- A song's video link can go straight into the schedule: **Links** in Preview,
  **Add "…" to the schedule**.
- Many sites don't allow being shown inside another page. If one stays blank,
  open it in a browser instead.
- In a browser, the output plays a video's sound only once it has been clicked
  (browsers block sound until then); the desktop app plays it straight away.

Logo: **Settings → Logo** chooses or adds the picture the **Logo** button (L)
shows. It is the account's, so every computer has it. With none chosen, the
Logo button opens that page.

Deleting: a song's row menu (⋯), several songs at once (click, then shift- or
⌘/Ctrl-click, and **Delete** in the bar that appears), a presentation's or a
picture's card menu, the menu beside the Bible list, a theme's menu. The app
asks first, saying which schedules, themes or the logo use it; what is live
can't be deleted until it is taken off the output.

Word and PDF documents: **Import files…** asks what a document is, and shows
what it will make before adding it.
- **Songs**: a lyric sheet. A bold line or a heading starts a song and is its
  title. Lines like "Verse 1", "Chorus:" or "1." start a part, and a blank line
  starts the next slide. They can go in a new collection named after the file.
- **Slides**: sermon notes, a slide for each heading and paragraph, as a
  presentation. A PDF becomes a slide for each page, as a picture.
- **Bible passages**: the references it names ("John 3:16-18", "Rom 8:28",
  "Juan 3:16"), in a chosen Bible, added to the schedule.
- Old Word files (`.doc`) aren't read: save them as `.docx` first.

Links on songs: the song editor's **Links** takes web addresses (a recording,
a rehearsal track, a chord chart), each with an optional label. A song with
links has a link mark in the list, and **Links** in Preview opens them in the
browser; the desktop app opens them in the computer's browser.

History: **History** at the bottom of the schedule panel lists what went live,
newest first: Today, Yesterday, then by date. It is there to show things again
quickly. Click its header to open it; it opens at half the panel, and the line
above it drags to size it. Closed, it waits at the bottom.
- Each entry is one showing of a song, passage, file or presentation, with
  the slides that were shown, in order ("Verse 1 · Verse 2 · Chorus").
  Moving between its slides adds nothing. Showing something else and coming
  back makes a new entry.
- Click an entry to preview it, or double-click to take it live, at the slide
  that was on screen when it left. Drag it into the schedule, or use its **+**.
- A song changed since shows as it is now (an amber dot). One deleted since
  (a red dot) still shows the words it showed then. It can't go back into the
  schedule, where it would only show as missing.
- **Search what was shown** looks through titles and words. The date list
  shows Today, Yesterday, the last 7 or 30 days, or a date you pick.
- An entry's **×** deletes it. **Clear history** (the bin in the header) clears
  all of it, after asking, on every computer.
- It is the account's, so every computer has it.

Account: **Settings → Account** (or **Account…** in the sync button's
popover) shows who is signed in and on how many computers, changes the
password, signs out the other computers, and signs out.
- A new password needs at least 8 characters. Changing it signs out every
  other computer and browser; the one used stays signed in.
- The user name can't be changed (each computer's copy of the library is
  kept under it). For a forgotten password, whoever runs the server sets a
  new one with `passwd` (see Deploying, below).

Drag schedule items to reorder them, drag songs or media from the library
into the schedule, or drop a theme on a schedule item to use it there.

The songs page (`/presenter/songs`, or **Open the songs page** in the main
menu) is public: every song of the church's library, for the choir to read
on a phone, with no sign-in.
- It has search, the collections as filters, each song's words in large
  type (adjustable), and its links. It works offline once opened.
- Each song has its own address, `/presenter/songs/<song>`, to send or
  bookmark.
- **Sign in to add songs** (at the bottom) with the church's account gives
  **Add a song**, and **Edit** on each song: title, credits, lyrics, links and
  collections. Changes go straight into the library, and the operator's
  computers get them as they sync. An edit keeps what the page doesn't show,
  such as the song's tags.
- It shows the songs of the church's account: the only account on the
  server, or the one named with `node server.js songs-account <name>`.

The planner (`/presenter/plan`, or **Open the planner** in the main menu) is for
pastors and others who prepare services. It signs in to the church's account,
and has the schedules and the library, with Preview but no Live, output or
alerts: nothing goes live from it (a double-click previews), and it leaves
out what only the operator uses (the History, keyboard shortcuts, the
companion app, and Settings other than Account, Bible and Appearance). Whoever runs the service sees the changes as they sync, with a note
saying the schedule changed on another computer.

Notes: a schedule item's **Add a note** (on hover) keeps a note for whoever runs
the service ("Skip verse 3"). It shows under the item, and never on screen.

Schedules are saved as you change them.
- Rename one by clicking its title.
- **New schedule** starts another.
- **Saved schedules** (the folder button) lists them all, newest first, to
  open, duplicate or delete.
- **Export this one…** writes a `*.schedule.json` with copies of the songs
  and themes it uses, so it opens on a computer without the account.
  **Import file…** reads one back, or a schedule saved by EasyWorship
  (`.ewsx`); its songs join the library. The reader matches OpenLP's EasyWorship
  importer, but has not yet been tried on a schedule EasyWorship saved (see
  docs/formats.md).

Collections and tags: the Songs tab's left column lists all songs, the
collections and the tags; click one to show only its songs.
- **+** beside Collections makes one. Drag songs onto it, or use a song's
  collection button (it adds or removes the song).
- A collection's menu (⋯) renames or deletes it. Deleting it leaves its songs
  in the library.

- Tags come from the songs: type them in the song editor, separated by
  commas.

Songs: use **New song** in the Songs tab, **Edit** on a row, or **Edit song** in
Preview. In the lyrics, a label line (Verse 1, Chorus…) starts a section and a
blank line starts the next slide.

## Free songs and Bibles for an account

`tools/library/add-to-account.mjs` adds them through the sync API, so every
computer signed in to the account gets them:

- `hymns <folder>`: the public-domain hymns of the Open Hymnal Project, from
  a checkout of <https://github.com/mzealey/openhymnal>. The words are read
  from its ABC music files (`tools/library/abc.mjs`), one song per hymn,
  tagged by its category, in a collection "Open Hymnal". Hymns with modern
  words (free for worship, but not public domain) are left out. Run again, it
  updates them, except songs edited in the app since.
- `bible <file.xml> [name] [abbrev]`: a Zefania XML Bible. The Cebuano Ang
  Biblia (1917, public domain) is on SourceForge's zefania-sharp project,
  under Bibles/CEB ("Bugna Version" keeps the 1917 New Testament).

```bash
PRESENTER_PASSWORD=… node tools/library/add-to-account.mjs https://bigclawdprojects.crabdance.com/presenter/ <user> hymns openhymnal-master
PRESENTER_PASSWORD=… node tools/library/add-to-account.mjs https://bigclawdprojects.crabdance.com/presenter/ <user> bible ceb.xml "Ang Biblia (Cebuano, 1917)" CEB
```

## Checks

Run `npm run check` before every commit. It runs the typecheck, the linter
and the format check, the unit tests, and the end-to-end tests of the real
built app.

```bash
npm run check        # all of the below
npm run typecheck    # every package and app (tsconfig.base.json: strict)
npm run lint         # Biome's linter (biome.jsonc explains each exception)
npm run format:check # Biome's formatter, 100 columns (npm run format writes it)
npm test             # unit tests, plus tests on EasyWorship's own files if reference/extract exists
npm run e2e          # build, then the browser and desktop end-to-end tests
E2E_DEV=1 node tools/e2e/web.mjs   # the browser tests against the dev server instead
node tools/e2e/web.mjs --to media  # the browser tests up to and including one group
```

The end-to-end tests need `reference/extract` (from `tools/re/extract.sh`)
and Google Chrome. They are muted, and the Electron windows stay hidden.
`npm run e2e` also fetches LibreOffice for the browser once
(`tools/dev/office-files.mjs`, about 60 MB, kept in `.cache/office/`), which
draws Word and PowerPoint files as pages.

The browser tests start their own sync server, with a throwaway data folder
and accounts `e2e-1`, `e2e-2`…. Each browser context signs in to its own.

- **`tools/e2e/web.mjs`** drives headless Chrome through these scenarios.
  They are in `tools/e2e/web/`, a file per area, with the servers, Chrome and
  the shared helpers in `web/setup.mjs`. They run in order, each building on
  the ones before, so `--to <group>` runs a prefix, `--only` runs the groups
  that stand alone (`library`, `accounts`, `account-rename`), and
  `E2E_LIST=1` prints the titles without starting anything. The header of
  `web.mjs` has the details. The scenarios cover:
  - an empty start;
  - importing the demo package and three Bibles, and rejecting other files;
  - song search;
  - building a schedule, reordering it, and finding it again after a reload;
  - themes, including a picture background added in the theme editor and
    shown on the output;
  - going live, which opens the output window, over a playing video
    background; Take off emptying Live;
  - keyboard stepping across items;
  - Black, Clear and Logo;
  - scripture in several Bibles;
  - media: adding pictures by button, by dropping files and by import, and
    a taken name getting a number; a name reused after a delete shows the
    new file;
  - deleting songs (several at once), presentations, Bibles, media and
    themes; what is live only when asked, coming off the output; and the
    deletes reaching another computer;
  - account settings: signing out the other computers, changing the
    password, and the logo added from Settings on an empty library;
  - presentations edited in LibreOffice: the demo's EasyWorship
    presentation written as a PowerPoint file, saved, and the same as before
    (transitions, auto-advance, box fills, text) without copying its
    pictures; a presentation renamed;
  - a kept Word original edited in LibreOffice's own editor in the browser,
    saved with LibreOffice's own Save, its pages drawn again; a real
    PowerPoint file as pages;
  - slide templates: the built-in ones (editable, and reset), one made by AI,
    a default for new presentations (made in LibreOffice), one from a
    PowerPoint deck's look;
  - an output window opened late;
  - saved schedules;
  - two computers on one account: the library, Bibles and files arrive,
    edits and deletes go both ways, a change made offline is sent later, and
    signing out takes the library off the computer;
  - a fit sweep: every one of the 223 demo songs, and the longest passages,
    must fit their text boxes;
  - records from a newer version: an unknown item type is shown, not a crash,
    and fields this version doesn't know survive an edit;
  - offline: with the tab closed and no internet, the app, its output and
    stage windows open, and a new version is offered and loaded;
  - History: what went live, with its slides, one entry per showing;
    previewed, dragged in, taken live again; changed and deleted songs; the
    date filters, a delete, clearing it;
  - links on songs; documents: a lyric sheet as songs (its own import), a
    Word file drawn as pages by LibreOffice, then scrolled and zoomed on the
    output, its original downloaded again; the same notes as slides and
    verses by AI, in their own words; a PDF's pages; a PowerPoint file as
    slides to edit;
  - the songs page on a phone: every song, its addresses, a reload, offline,
    and a song added and edited after signing in, reaching the operator;
  - the planner: no Live, a song and a note reaching the operator, the
    output untouched by a planner in the same browser;
  - videos from other sites (stand-in players): played, paused, Clear and
    Black; a picture link downloaded; a page;
  - slides and verses from a sermon by AI (a stand-in for Claude): its own
    words, where each verse came up, a song, a new schedule in order.

  It also fails on any page error or failed request. It takes over ten
  minutes; run it in the background.
- **`tools/e2e/layout.mjs`** checks the operator window at 1280×720,
  1366×768, 1600×1000 and 1920×1080:
  - no control in a bar is clipped, pushed off screen or overlapping another;
  - Preview and Live always show their selected slide's thumbnail whole;
  - the song and theme editors (with the picture picker open), the menu,
    the popovers, the
    account settings and the selected-songs bar fit;
  - a song row's buttons line up;
  - History opens at half the schedule panel, and closed sits at its bottom.
- **`tools/e2e/desktop.mjs`** runs the Electron app the same way:
  - `app://` serving;
  - import, and a PDF page by page (pdf.js from `app://`);
  - a Word file drawn as pages by LibreOffice, in its own isolated frame;
  - the output window and where it is placed;
  - Black;
  - a song's link handed to the system's browser, never opened as a window;
  - signing in to sync: the library goes to the server, and stays after
    signing out.

- **`tools/e2e/render.mjs`** is the render check. It compares our slides
  with EasyWorship's own renders of the same slides: line count, line
  widths, where the text block starts and how tall it is, and the credit's
  position. `--explore` also ranks candidate fonts. Its side-by-side images
  go to `tools/e2e/out/render/`.
  - It skips without `reference/renders`.
  - To get renders, show slides in EasyWorship, then run
    `tools/re/ew_thumbs.py`.
  - To snapshot the profile itself, run
    `rsync -a /Users/Shared/Softouch/Easyworship/Default/ reference/profile/Default/`.

Screenshots go to `tools/e2e/out/`.

## Deploying the web version

`tools/release/deploy.sh` builds the web version and puts it on clawd at
<https://bigclawdprojects.crabdance.com/presenter/>, with the sync server
beside it:

- It deploys what is committed (pass `--allow-dirty` to override).
- `--dry-run` only stages it.
- It puts LibreOffice for the browser (`.cache/office/`, fetched and checked
  by `tools/dev/office-files.mjs`) beside the site, under `office/<version>/`.
  The first deploy of a version sends about 330 MB; later ones skip it.
- The deployed commit is in `/presenter/version.json`.
- The accounts and libraries are in the Docker volume `presenter-data`, which
  a deploy leaves alone.
- The AI helper runs on clawd as the user service `presenter-ai`. It runs
  `claude -p` (signed in there) with no tools, over a Unix socket the API
  container mounts (`~/.local/share/presenter-ai/ai.sock`). The deploy
  installs and restarts it. To see it: `ssh clawd systemctl --user status presenter-ai`.
- The songs page shows the songs of the account named with
  `ssh clawd docker exec presenter-api node /app/server.js songs-account <name>`
  (`admin` there), else of the only account.
- Accounts: `ssh clawd docker exec presenter-api node /app/server.js add-user <name>`
  prints a password. Also `passwd <name>`, `remove-user <name>`,
  `rename-user <name> <new name>` (signed-in computers keep going and learn
  the new name on their next sync) and `users`.
- Files no record names any more are deleted once a day, after a day unused.
  To see what would go: `ssh clawd docker exec presenter-api node /app/server.js clean-files --dry-run`
  (without `--dry-run`, it deletes them now).
- `tools/e2e/live.sh` runs the browser tests against the live copy, with
  throwaway accounts it makes and then removes.

`packages/core` holds the data model and the EasyWorship importers:

- songs, with the lyrics RTF split into labelled slides;
- `.ewb` Bibles;
- themes;
- `.ewpck` packages;
- scripture references such as "Jn 3:16-18".

## Reverse-engineering tools

`reference/` is git-ignored. It holds the EasyWorship DMG
(`reference/EasyWorship-8.0.49.dmg`) and what is extracted from it.

```bash
tools/re/extract.sh                          # DMG -> reference/extract/
python3 -I tools/re/ewb_dump.py reference/extract/plugins/Bibles/KJV.ewb 43 3 16
python3 -I tools/re/ewb_dump.py reference/extract/plugins/Bibles/KJV.ewb --check
python3 -I tools/re/shaderdata.py reference/extract/plugins/Transitions/hlsl
python3 -I tools/re/rtti_enum.py reference/extract/app/EasyWorship.arm64 ptSong etText   # Delphi enum values
python3 -I tools/re/ew_thumbs.py    # EasyWorship's own slide renders → reference/renders (for the render check)
```

Use `sqlite3 -readonly` for the profile databases in
`reference/extract/demo/Data/`.

The [rea](https://github.com/morluto/rea) toolkit is installed globally as
`rea`, with npm, and registered as an MCP server for Claude Code. Its
`inspect-sqlite-database` command needs `--worker-timeout-ms 120000` or more
on these databases.

Native decompilation of the main binary would need Ghidra and a JDK. Neither
is installed, and the formats did not need it.
