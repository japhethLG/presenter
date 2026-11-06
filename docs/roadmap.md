# Roadmap: features to explore

Researched 28 October 2026, then built the same day: items 0 to 8 are done,
each on its own branch, merged and deployed. Each section starts with what
was built and what changed from the plan, then keeps the research. Sizes are
rough: **S** is about a day, **M** a few days, **L** a week or more.

## Where it stands

| #   | Feature                                                                          | State                                                                                                                                                                                                                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Old versions tolerate new content                                                | Done; desktop 0.2.3                                                                                                                                                                                                                                                                                                                                                             |
| 1   | Offline                                                                          | Done                                                                                                                                                                                                                                                                                                                                                                            |
| 2   | History                                                                          | Done; later moved into the schedule panel, records the slides shown, one entry per showing, with delete, clear and date filters; the CCLI report was taken out                                                                                                                                                                                                                  |
| 3   | Links on songs                                                                   | Done; audio uploads still to do                                                                                                                                                                                                                                                                                                                                                 |
| 4   | Word and PDF                                                                     | Done                                                                                                                                                                                                                                                                                                                                                                            |
| 5   | Songs page                                                                       | Done; later made public with every song (no public collections), at `/songs` and `/songs/<song>`, with adding and editing songs once signed in                                                                                                                                                                                                                                  |
| 6   | Planner                                                                          | Done, at `/plan`, behind the church's account; a planner-only link is still to do                                                                                                                                                                                                                                                                                               |
| 7   | Picture and video links                                                          | Done                                                                                                                                                                                                                                                                                                                                                                            |
| 8   | AI planning from a sermon                                                        | Done, on the Claude Code CLI on clawd for testing; it moves to an API key before others use it                                                                                                                                                                                                                                                                                  |
| 9   | Listening for verses                                                             | Built (`feature/listening`): Listen in the top bar hears the preacher on this computer (Meta's Omnilingual ASR, Cebuano and English) and suggests the verses said or quoted above Preview. Tried on one English sermon; Bisaya sermons still to try                                                                                                                             |
| 10  | Documents as they are; AI slides in the document's own words; editors; templates | Done: pages, LibreOffice in the browser, AI slides and verses, templates, keeping the original. Later, the app's own presentation editor was removed: every presentation is a PowerPoint file, edited in LibreOffice                                                                                                                                                            |
| 11  | PowerPoint animations on the output                                              | Done on a Mac and Windows through Presenter Companion: PowerPoint itself plays the slideshow, unseen, its pictures streamed to the output, and draws the slides; PowerPoint and Word edit the files, each save coming back. LibreOffice 26.8 (built for the browser here) is the stand-in where there is no companion: slideshows off by default, drawing and editing as before |
| 12  | Live's tabs: back to the sermon after a verse                                    | Done: Words, Presentations and Media tabs, each where it was left (a PowerPoint at its slide and click, its show kept), Back (Backspace, the phone remote), History by tab                                                                                                                                                                                                      |
| 13  | Updates for the desktop apps                                                     | Done in 0.8.0: both apps download a newer version from the site, check it, and put it in (the desktop app on Restart to update or quit; the companion by itself between services); since 0.19 either can be asked to look now (Settings → Updates; the companion's menu); Mac builds signed with one self-signed certificate, so macOS's permissions last across versions       |
| —   | A new name                                                                       | Waiting on a choice                                                                                                                                                                                                                                                                                                                                                             |

The desktop app is 0.29.0: it has everything above (0.27.0 is the restructuring of docs/refactor-plan.md, and 0.28.0 one page and one router for every address, docs/architecture.md "Pages and their addresses": no change in what it does or how it looks; 0.29.0 adds references read with spaces, inline completion in the songs and scripture searches, and the remote's Previous and Next disabled at the ends). Presenter Companion, the small app the website (and the desktop app, which installs it) uses for PowerPoint and Word, is its own app since 0.5.0; since 0.6.0 it drives PowerPoint and Word on Windows too, tested there with real Office.

## The ranking

| #   | Feature                                                                                                                     | Size             | Why it sits here                                                                                             | Depends on                           |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| 0   | [Old versions tolerate new content](#0-old-versions-tolerate-new-content)                                                   | S                | Every feature below adds data an older app must not crash on                                                 | nothing                              |
| 1   | [Offline: the page opens without internet](#1-offline-the-page-opens-without-internet)                                      | S–M              | Today a closed tab, a reload or a newly opened output window fails without internet: a real risk on a Sunday | nothing                              |
| 2   | [History of what was shown](#2-history-of-what-was-shown)                                                                   | M                | High value every Sunday, no outside services                                                                 | 0                                    |
| 3   | [Links on songs](#3-links-on-songs)                                                                                         | S                | Small, and the songs page and playing links build on it                                                      | 0                                    |
| 4   | [Documents: .docx and PDF](#4-documents-docx-and-pdf)                                                                       | M                | Lyric sheets into songs, notes into slides, sermon references into scripture, all without AI                 | nothing                              |
| 5   | [Songs page for the choir (public)](#5-songs-page-for-the-choir-public)                                                     | M                | The first page for people who aren't operators                                                               | 3                                    |
| 6   | [Planner page for pastors](#6-planner-page-for-pastors)                                                                     | M                | Lets others prepare schedules without touching the live controls                                             | nothing                              |
| 7   | [Picture and video links, played in a service](#7-picture-and-video-links-played-in-a-service)                              | M–L              | Useful; needs internet at church; each site's player behaves differently                                     | 0, 3                                 |
| 8   | [AI: a schedule and slides from a sermon](#8-ai-a-schedule-and-slides-from-a-sermon)                                        | M                | Smaller than it looks once document import finds the verses                                                  | 4 (and 6 to use it from the planner) |
| 9   | [Listening for verses](#9-listening-for-verses)                                                                             | L                | Nice to have; speech recognition for Bisaya was the open question (Omnilingual ASR has Cebuano)              | nothing                              |
| 10  | [Documents as they are, and slides built around their words](#10-documents-as-they-are-and-slides-built-around-their-words) | L (A–E together) | Pages for every document, and AI slides that keep the exact wording; replaces parts of 4 and 8               | 4, 8                                 |
| —   | [A new name](#a-new-name-choices)                                                                                           | S                | Independent of the rest; cheap only if decided before more people install the app                            | your choice                          |

"Multi domain" is read here as separate pages on the same server: the operator,
the songs page (5, `/songs`), the planner (6, `/plan`), and the phone remote.
The remote exists, but only in the desktop app, on its local network
(`apps/desktop/remote.js`). Separate subdomains are possible later through
Caddy; the API stays the same.

## 0. Old versions tolerate new content

**Done** (28 October, `feature/newer-content`, desktop 0.2.3).

**Problem.** A desktop app on version 0.2.2 receives every record through sync.
If a newer version adds a schedule item type (a link, an embed), 0.2.2 crashes:
`slidesOf` in `useOperator.ts` has no `default` branch and returns `undefined`,
and `TYPE_ICON[item.type]` in `App.tsx` is `undefined` too. Both are used
without a check.

**Fix.**
- Unknown item types show as "Needs a newer version of Presenter" with no
  slides, the way unknown Bible formats already do (`format` in
  `StoredBible`).
- Editors keep fields they don't know when they save. Otherwise editing a song
  on an old version would drop a newer field such as `links`.

Ship this release first, and give people time to update before any new type is
written.

## 1. Offline: the page opens without internet

**Done** (28 October, `feature/offline`).

**What happens today** (checked in the code: there is no service worker and no
web app manifest):

| Situation                                             | Today                                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| The tab stays open and the internet goes              | Everything keeps working: the library, Bibles and media are on the computer (IndexedDB), and changes wait to be sent.        |
| The tab is closed, or reloaded, without internet      | The browser can't load the page: its own "no internet" error. The library is still on the computer, but nothing can open it. |
| The Output or Stage window is opened without internet | It fails the same way, even with the operator tab open: `output.html` and `stage.html` come from the server.                 |
| The desktop app without internet                      | Works: it carries its own copy of the pages.                                                                                 |

**The fix: an offline-capable web app.**
- A service worker keeps a copy of the app's pages and files:
  - `index.html`, `output.html` and `stage.html`;
  - the hashed files under `assets/`, and sql.js's `.wasm`.

  When the network is down, it serves them from that copy.
  [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (MIT, built on Workbox)
  generates this from the Vite build.
- A web app manifest lets Chrome and Edge **install** it: it then opens in its
  own window from the dock or Start menu, like the desktop app.
- **New versions.** A new version is fetched in the background, and the app
  offers "A new version is ready. Reload". It never reloads by itself in the
  middle of a service.
- **Sign-in.** It already works offline: the token is kept on the computer.
  Only the very first sign-in needs the internet, and sync shows "Offline" until
  the network is back.
- **Ask the browser to keep the data** with `navigator.storage.persist()`.
  Chrome grants it more readily to an installed app.
- **Test.** A browser test reloads the page and opens the output with the
  network off (Playwright's `setOffline`).

**Safari needs care.**
- Safari deletes a site's stored data, including the service worker and
  IndexedDB, after seven days without a visit. A church that meets weekly sits
  right at that edge.
- An app added to the Dock or Home Screen is exempt
  ([web.dev on storage](https://web.dev/storage-for-the-web), [Search Engine
  Land on the 7-day cap](https://searchengineland.com/what-safaris-7-day-cap-on-script-writeable-storage-means-for-pwa-developers-332519)).
- There are reports of eviction even then
  ([WebKit bug 232302](https://bugs.webkit.org/show_bug.cgi?id=232302)).
- So on Macs: the desktop app, or Safari's "Add to Dock". For laptops in
  general: Chrome or Edge with the app installed.

**Risks.**
- An old copy served while the server has changed. The API stays compatible
  within a version (as now), and the app offers the update.
- The output must not reload itself during a service.

## 2. History of what was shown

**Done** (28 October, `feature/history`), then reworked the same day:
`feature/history-in-schedule`, `feature/history-controls` and
`fix/row-actions-and-history-slides`.

**As built.**
- History is a collapsible section at the bottom of the schedule panel, as
  VS Code's Outline and Timeline sit under its files. It opens at half the
  panel, can be resized, and waits at the bottom when closed.
- It is there to show things again quickly. Click an entry to preview it,
  double-click to take it live (at the slide that was on screen when it
  left), or drag it into the schedule.
- One entry is one showing of a song, passage, file, presentation or link,
  with the slides shown in order ("Verse 1 · Verse 2"). Moving between its
  slides adds nothing. Showing something else and coming back is a new entry.
- Each entry keeps the words it showed. A song changed since shows as it is
  now (an amber dot). One deleted since (a red dot) still shows its old words,
  and can't go back into the schedule.
- It has search, date filters (Today, Yesterday, the last 7 or 30 days, a
  date), an entry's delete, and Clear history.
- A CCLI report was built too, then taken out (not needed), along
  with the CCLI number on songs.

**The research, as written before.** A log of what went live, in which
service, and when, kept on the server for the whole account, for "what did we
sing last Sunday?" and not repeating songs too often. Each entry stores what
was shown at the time, not a link to it, so later edits and deletes don't
rewrite the past: a song's title, author, copyright and the lines of its slides;
a passage's Bible and text; a picture's path and file hash; a presentation's
slide labels. It is a store `history`, in IndexedDB and on the server, written
in `useOperator.ts`. The server never deletes files on its own
([architecture.md](architecture.md)), so a picture in the history stays
viewable; if cleanup of server files is ever added, history must count as a use.

**Risks.** Few. A device's clock decides the time. Entries are small.

## 3. Links on songs

**Done** (28 October, `feature/song-links`). Audio uploads (`Audio/`) are
still to do.

**What it means.** A song can carry links: a YouTube recording, a rehearsal
track, a chord chart, the choir's own upload. The songs page (5) shows them,
and edits them; the operator can open them, or play them (7).

**Where it fits.**
- `Song` in `packages/core/src/model.ts` gets `links?: { label: string; url: string }[]`.
- The song editor gets a Links field.
- In Preview, "Open link" opens it in the browser.
- A video link shows its site's thumbnail.
- EasyWorship imports don't have links; a re-import keeps them, as it keeps
  other edits (`edited`).

**Choir uploads.** Audio files would join the library under `Audio/`. The
media store already keeps any file type, but the app only shows pictures and
videos today.

**Risks.** Old clients dropping the field when they save (0 fixes it).

## 4. Documents: .docx and PDF

**Done** (28 October, `feature/documents`).

**What it means.** Three uses, all without AI:

1. **Lyric sheets into songs.** Choirs often keep lyrics in Word. Headings or
   bold lines become song titles. Lines like "Verse 1" or "Chorus" and blank
   lines split sections, as the song editor already does.
2. **Sermon notes into a presentation.** One slide per heading or paragraph,
   to edit after.
3. **Verses from a sermon into the schedule.** The text is scanned for
   references and each becomes a scripture item. `parsePassage` and `findBook`
   (`packages/core/src/scripture.ts`) already understand English and Cebuano
   book names ("Juan 3:16", "Mga Salmo 23"). They need one addition: finding
   references inside running text rather than parsing one reference. This is
   most of what "verses from the sermon" asks for, and it is free, works
   offline, and keeps the sermon on the computer.

**How.**
- **.docx:** [mammoth.js](https://github.com/mwilliamson/mammoth.js) (BSD-2)
  reads it in the browser into headings and paragraphs.
- **PDF:** [pdf.js](https://mozilla.github.io/pdf.js/) (Apache-2.0) reads its
  text, and can also draw each page as a picture. A PDF exported from Canva or
  PowerPoint could then be shown page by page, like a presentation.
- **Old .doc files: not supported** (decided). The app asks for the file to be
  saved as .docx. Google Docs can be downloaded as .docx.

**Risks.** Word documents vary a lot. Imports should open in the song editor
or a preview to check before saving.

## 5. Songs page for the choir (public)

**Done** (28 October, `feature/choir-page`), then changed:
`feature/page-routes`, `fix/nested-assets` and `feature/songs-page-edit`.

**As built.**
- A public page for phones, with no sign-in, showing every song of the
  church's account: the server's only account, or the one named with
  `node server.js songs-account <name>`. The app isn't shared with other
  churches, so there is no account in the address, and no public collections.
- It has search, the collections as filters, a song's words in large type
  (adjustable), its links and credits. It works offline once opened.
- Its addresses are `/presenter/songs` and `/presenter/songs/<song>`. A song's
  address can be reloaded, bookmarked and sent, and back and forward work.
- **Sign in to add songs** (with the church's account) gives **Add a song**
  and **Edit** on each song: title, credits, lyrics, links and collections.
  An edit keeps what the page doesn't show (tags).
- The server's one public endpoint, `GET /api/public/songs`, returns only the
  songs' words, credits and links, and the collections.

**The plan, as written before:** an address per church
(`/presenter/songs/<account>`), with each church choosing which collections to
publish. That was dropped when the app stayed with one church.

**Sharing song data with another church** is a separate need: export and
import a standard format. Two options:
- [OpenLyrics](https://docs.openlyrics.org/) XML (OpenLP and others read it);
- ChordPro.

The schedule file (`*.schedule.json`) already carries songs and could be the
first step.

**Licensing:** not a concern for now (decided).

## 6. Planner page for pastors

**Done** (28 October, `feature/planner`), signed in with the church's account,
and with notes on schedule items. A planner link that can only change
schedules is still to do.

**What it means.** A page at `/presenter/plan` for building schedules:
- pick songs, scripture, media and presentations;
- write notes;
- reorder.

It has no Live, output or alerts. The operator sees the changes through sync,
as another computer's changes arrive now. It's also where the AI planner (8)
would live.

**Access.** Anyone could read a public page, but editing schedules can't be
open to anyone with the address, or anyone could change Sunday's schedule. Two
ways, for when it is built:
- **The church's account.** The pastor signs in to the same account, on a page
  that only shows planning. This needs no new work on the server, and is the
  way to start.
- **A planner link.** It gives access that can only change schedules, so the
  pastor doesn't need the account's password. The server then has to:
  - give the token a scope;
  - refuse writes outside it;
  - send only the stores in scope from `/changes`;
  - serve from `/files` only files a readable record names.

  Build this later, if the account's password shouldn't be shared.

**Risks.** A schedule is synced as one record, and the newer change wins. If a
pastor and the operator edit the same schedule at once, one person's change is
lost. Options:
- merge item by item;
- lock a schedule while it is live;
- tell the planner it changed elsewhere and offer to reload.

The last is the simplest.

## 7. Picture and video links, played in a service

**Done** (28 October, `feature/video-links`). Checked against the real YouTube
player in Chrome (it plays, and pauses on the app's message) and in the
desktop app's output (it starts on its own, with sound, with no error 153).
Facebook, TikTok, Dailymotion and Google Drive are shown with their players,
untested against the real sites.

**Licensing:** not a concern for now (decided). Any link can be used.

**Pictures from a link.** Download a copy into the library when the link is
added, so it works offline and doesn't change under you. Browsers often can't
fetch another site's picture (CORS), so the server would fetch it. That server
fetch must:
- allow only http and https;
- cap the size;
- refuse local and private addresses, so it can't be used to reach other
  services on the server.

**Video files from a link** (an .mp4, .webm): the same, downloaded into the
library, so they play offline.

**Videos on other sites are embedded.** Their sites don't allow downloading
them, so each site's own player plays them, and each player behaves differently:

| Site                                               | How it would play                                                                                                    | Control from the operator         | Notes                                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------- |
| YouTube                                            | IFrame Player API                                                                                                    | play, pause, seek, volume, events | Needs a `Referer` (error 153), below                                                |
| Facebook (public videos; many churches post there) | [Embedded Video Player](https://developers.facebook.com/docs/plugins/embedded-video-player/) with the JavaScript SDK | play, pause, mute, events         | Only public videos; autoplay starts muted; reported to be inconsistent              |
| Vimeo                                              | Vimeo's Player SDK (player.js)                                                                                       | play, pause, seek, volume, events | Private videos need the owner to allow embedding                                    |
| Dailymotion                                        | [Player](https://developers.dailymotion.com/player/) with its API                                                    | play, pause, mute                 |                                                                                     |
| TikTok                                             | The [v1 embed player](https://developers.tiktok.com/docs/en/embed-player)                                            | little (an autoplay setting)      | Vertical video: shown in the middle with black bars                                 |
| Instagram Reels                                    | oEmbed embed only                                                                                                    | none (no autoplay found)          | Better as a link to open, or ask the owner for the file                             |
| Google Drive                                       | The file's preview page in a frame                                                                                   | none                              | The church's own files are better downloaded into the library (a public share link) |
| Anything else                                      | The page in a frame, if the site allows framing                                                                      | none                              | Many sites forbid framing. The desktop app could show them in its own window.       |

- **How it fits.**
  - A new kind of media item holds the link and the site.
  - On the output, the site's player plays it.
  - Preview, Live and the thumbnails show the video's still picture (from the
    site's oEmbed data), not more players: several players would play the sound
    out of step.
  - The operator plays and pauses it over the output channel, which carries the
    live state today.
  - A site without a control API only gets "show" and "take off".
- **Sound.** Browsers block autoplay with sound in a window nobody has clicked;
  the output already asks for a click to fill its screen. The desktop app can
  turn the block off (Electron's `autoplayPolicy`).
- **Error 153.** YouTube now refuses embeds that don't send a `Referer`. The
  web version sends one. The desktop app serves its pages from `app://presenter`,
  which may send none, so it may have to set one itself
  ([Simon Willison on error 153](https://til.simonwillison.net/youtube/fixing-153-embed)).
- **Limits.** Embeds need internet at church. Ads can appear. Videos whose
  owners turned off embedding won't play. A downloaded file has none of these
  problems.
- **Where it fits in the code.**
  - `Fill` and `ScheduleItem` in `model.ts`;
  - `SlideView.tsx` and `TransitionStage.tsx` for the output;
  - a link input next to "Add pictures and videos…";
  - step 0 must be out first.

## 8. AI: a schedule and slides from a sermon

**Done** (28 October, `feature/ai-planner`), on the Claude Code CLI signed in
on clawd, for testing, as decided. Moving to an API key replaces `socketAi` in
`apps/server/server.js` with a call to the Messages API.

**What it means.**
1. The pastor uploads a sermon (.docx, PDF or text), in the planner or the
   operator.
2. The references are found with no AI (4).
3. An AI model adds what a parser can't:
   - slides for the main points and key quotes;
   - songs from the library that fit the theme (it gets their titles, tags and
     first lines, not whole lyrics);
   - an order for the service.
4. The result is a proposed schedule and presentation for review. Nothing is
   added until someone accepts it.

The server makes the call, so no key or login reaches a browser. A limit per
account per month keeps it bounded.

**Which AI.** You suggested the Claude CLI on clawd, OpenCode, or Antigravity
or Gemini, which are free or part of a plan. What their terms and docs say:

| Option                                                              | Allowed for this?                                                                                                                                                                                                                                                                                                  | Cost                                                                                                                                                                                                                                                                                                           | Notes                                                                                                                                                               |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude CLI (`claude -p`) on clawd, signed in with a Pro or Max plan | **No.** Anthropic's terms don't allow routing requests "through Free, Pro, or Max plan credentials on behalf of their users"; products should use API keys ([Claude Code legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)). The plans' limits also assume "ordinary, individual usage". | Part of the plan                                                                                                                                                                                                                                                                                               | Anthropic says it may enforce this without notice, which could cut off your own Claude Code use too.                                                                |
| **Claude API key**                                                  | Yes: the route the terms describe for products                                                                                                                                                                                                                                                                     | Pay per use. At the 28 October 2026 list prices, a long sermon (about 10,000 tokens in, 3,000 out) is about **$0.10 on Claude Opus 5.5** ($4 / $20 per million tokens, plus its thinking) and **well under a cent on Claude Haiku 5.5** ($0.10 / $0.50). A sermon every week for a year: about $5 on Opus 5.5. | Reads PDFs directly; structured outputs return JSON in the app's shapes.                                                                                            |
| Gemini API key (Google AI Studio), free tier                        | Yes, programmatic use is what it's for                                                                                                                                                                                                                                                                             | Free, within daily limits. Reports in 2026 disagree on how much the free tier was cut ([Gemini CLI quotas](https://geminicli.com/docs/resources/quota-and-pricing/), [Tembo](https://www.tembo.io/blog/gemini-cli-pricing)).                                                                                   | Free-tier prompts and answers are used to improve Google's products, and people at Google may read them. Sermons are preached in public, so this may be acceptable. |
| Gemini CLI, headless, signed in with a Google account               | Unclear for a service used by others. A community answer says scripted use of your own account is fine; there is no official ruling ([Google AI forum](https://discuss.ai.google.dev/t/headless-agy-runs-launched-by-a-script-from-another-ai-coding-tool-within-the-additional-terms/185494)).                    | Free or part of a Google AI plan                                                                                                                                                                                                                                                                               | Same data use as above on the free tier.                                                                                                                            |
| Antigravity                                                         | Not for this: it's a coding IDE. Its programmatic access is a paid Google Cloud API ([pricing](https://antigravity.google/pricing)).                                                                                                                                                                               | —                                                                                                                                                                                                                                                                                                              | —                                                                                                                                                                   |
| OpenCode (`opencode run`) with its free Zen models                  | Works headless on a server ([OpenCode CLI](https://opencode.ai/docs/en/cli))                                                                                                                                                                                                                                       | Free models                                                                                                                                                                                                                                                                                                    | Free models may be trained on your data; the list of free models changes often; quality varies. OpenCode itself is just a tool, so its terms are its model's.       |

**Recommendation.**
- Build the server feature so the provider can be switched, and treat the AI
  as optional: the references (4) work without it.
- For quality with clear terms, use a Claude API key. It costs a few dollars a
  year at one sermon a week.
- For no cost, use a Gemini API key on the free tier, accepting Google's use of
  the text.
- Avoid the Claude subscription route; the terms rule it out.

**Risks.**
- How well each model handles Cebuano sermons needs testing on real ones.
- Song suggestions are only as good as the library's tags.

## 9. Listening for verses

**Built** (1 November, `feature/listening`). While the preacher speaks, the
app hears "turn with me to John 3:16" (or "Juan tres disisais", or a verse
quoted without its reference) and suggests it above Preview. One click
previews it, a double-click puts it live; it never goes live by itself.

**How it hears.**
1. The microphone (Settings, Listening: the sound board's feed is best), in a
   hidden frame of its own (`listen.html`, isolated like LibreOffice's for its
   threads).
2. The sound is cut into pieces at the speaker's pauses (4 to 12 seconds), and
   the piece going on is read again about every second and a half, so a
   reference shows a second or two after it's said
   (`apps/web/src/listen/speech.ts`, `worker.ts`).
3. Speech to text on this computer: Meta's
   [Omnilingual ASR](https://github.com/facebookresearch/omnilingual-asr), CTC
   300M v2, int8 (about 330 MB, downloaded once; `apps/web/listen.json`), run
   with ONNX Runtime's WebAssembly. 1,600 languages, with no language to
   choose: Cebuano (197 hours of training, 2% character error for Meta's
   largest model) and English, mixed. Whisper has no Cebuano.
4. What was heard, as suggestions (`packages/core`):
   - `findSpoken`: a book name (English, Cebuano, Spanish forms) with numbers
     after it, in English, Spanish-in-Cebuano ("tres", "disisais", "baynte") or
     Cebuano's own ("napulog unom"), "chapter"/"kapitulo", "verse"/"bersikulo",
     digits ("John 3:16", "316"); words a letter or two off, and the letters
     recognition mixes up (l/r, w/u). A book name alone is nothing ("Mark my
     words"), and the chapter and verse must exist.
   - `VerseIndex`: a verse quoted without its reference, by its words, five in a
     row at least, in any of the library's Bibles.
   - `Hearing`: "verse eighteen" alone is of the passage shown live, for as long
     as it's shown, or of one named or quoted since, for twenty minutes; the
     same suggestion doesn't come twice in two.

**Tried on.** One English sermon, 51 minutes (my3bc.com, "Solomon on how to be
happy", Proverbs 3:13): 30 suggestions, none seen to be wrong, most of them
verses quoted from the King James without their reference. The model took 4%
of the time natively (4 threads); in Chrome's WebAssembly on 4 threads, about
20% on an M4. Cebuano was tried only on synthesized speech (Meta's MMS TTS):
book names and Spanish numbers come through, misheard more than English.

`node tools/dev/listen.mjs <recording> [--bible <zefania.xml>]` runs a recording
through the same steps and prints the transcript and the suggestions: the way
to try a church's own sermons.

**More models, a system check, streaming** (2 November,
`feature/listening-models`).
- Models (Settings, Listening): Meta's Omnilingual 300M and 1B (about 1 GB),
  each in the page or natively, and OpenAI's
  Whisper tiny, base, small (page) and large-v3-turbo (graphics chip). Whisper
  hears one language, told it, and no Cebuano; on the English sermon Whisper
  base found as many as Omnilingual (32 against 30 and 33), small no more at
  three times the work.
- Whisper runs through Transformers.js on the same ONNX Runtime, from our own
  copies of its files. whisper.apr, a Rust engine with "streaming", was tried:
  on this M4 it read 3–4 times slower than ONNX Runtime natively (tiny 1.3 s
  against 0.45 s for 11 s of speech), its own figure in Chrome is 0.62 s a
  second of speech against ONNX Runtime's 0.05, and its browser build needs a
  WebAssembly-capable C compiler macOS doesn't have.
- The desktop app runs Omnilingual natively (ONNX Runtime for Node): four
  times the page's speed (300M: 0.04 s a second of speech on an M4, natively;
  1B: 0.11), and DirectML on Windows. The 1B in a page (Chrome, four
  threads): 0.65 s a second of speech and about 3.9 GB, so it keeps up at the
  speaker's pauses rather than word by word.
- The system check times the 300M on this computer and judges every model
  from that: which keeps up, which is too slow, which needs more memory than
  there is, which can't run here. It recommends the largest Omnilingual that
  keeps up.
- Streaming: no model here streams word by word (each reads a whole stretch of
  sound). The closest, as whisper_streaming does it: the piece going on is read
  again every 1.5 s from its last settled word, and words two readings agree
  on are settled; suggestions come from settled words. A reference shows one
  to three seconds after it's said.
- Omnilingual 1B against 300M: on synthesized Cebuano it heard "Juan
  kapitulo 3 versikulo 16" where the 300M heard "njuan kapitulo ei 6"
  (suggesting a wrong Psalm 20); on the English sermon, about the same.

**An answer key** (2 November). Gemini, which hears audio, listed every
reference in the English sermon (`tools/dev/listen-key.mjs`): 79, of which 21 an
operator would show; the rest are phrases quoted in passing ("God manifest in
the flesh"), allusions (Jesus at twelve in the temple) and books named. Scored
against it (`tools/dev/listen.mjs --replay … --key …`), the 1B's transcript found
20 of the 21 and suggested 3 wrong verses, all from numbers misheard:
"Proverbs 16:20" heard as "proverbs 620" (now the chapter being read, 16, when
its last figure matches), "twenty eightand" ("eight" run into "and", now
split, as is "twentynine"), and "Psalm 115 says" read as "sais", Cebuano for
six (a short word is a number only as said). The miss was "happy is everyone
that retaineth her": the KJV's "every one" (compounds the KJV writes as two
words are split), and "every one that", in hundreds of verses, broke the
quote's row (a run too common to count now bridges it). After: 21 of 21, none
wrong; Whisper small the same, the 300M 19 and one wrong, Whisper base 20 and
one wrong, all from garbled words.
- A verbatim transcript (`tools/dev/listen-key.mjs --transcript`: Gemini writes
  down the words, numbers as said, no references picked out), replayed,
  shows what the app makes of words heard right; and read through by Claude
  it gave a second key, 46 references, 23 to show. Heard right, two more
  slips showed: "twenty-eight" with a hyphen wasn't a number (so "verse
  fourteen" went to the passage before; now a verse just after a book named
  isn't another book's), and "The Bible says the expectation of the wicked
  shall perish" (Proverbs 10:28) was too short a quote to be sure of (after
  "the Bible says", "it is written", "ang Bibliya nag-ingon", a quote needs
  half the score). Against that key: the transcript, the 1B and Whisper
  small 23 of 23, none wrong; Whisper base 22, the 300M 21.
- Transcription against Gemini's (8,136 words; digits as words): Whisper
  small 5.6% of words wrong, the 1B 6.0%, Whisper base 7.8%, the 300M 11.6%.
  Of the book names and numbers (163 words): 90%, 88%, 85%, 73% right.
  Whisper leaves out repetitions and false starts; the 1B keeps them, and
  misses casual words ("them" as "him"); the 300M confuses short ones ("and"
  as "in", "unto" as "under"). The 1B is as good as Whisper small in English,
  twice as fast natively, and hears Cebuano.
- "Turn to John 3:16", "verse 17", "the next verse", a verse read without its
  reference: all came through in this sermon. Allusions and phrases in passing
  aren't suggested, and an operator wouldn't show them.

**Autopilot** (2 November, `feature/listening-autopilot`): verses heard go to
the output (or Preview) by themselves, after a wait that lets a corrected
reference replace a hasty one, each kept up a while before the next, never
over a song or presentation unless allowed, never a whole chapter; quotes
only when asked. Settings, Listening; a switch and the next verse's countdown,
with Cancel, on the Heard strip. With it, Whisper on the graphics chip
(WebGPU) works at last: the listening frame gave ONNX Runtime its "jsep"
build, which has no WebGPU for ort.webgpu (`webgpuInit is not a function`);
it has the "asyncify" build now, as fast on WebAssembly (the 300M 0.23 s a
second of speech on an M4). Whisper base 1.3 s a reading on WebGPU, small 3.2,
large-v3-turbo 1.3. Omnilingual isn't offered on WebGPU.

**A Bisaya sermon, and how soon** (2 November). The first real Bisaya
recording: "The Power of Giving" (Paglaom Online Ministry, 37 minutes),
Cebuano with English throughout. Its 8 references to show were all said or
read in English inside Cebuano sentences ("Mao bitaw ang Matthew six
thirty-three"). Read whole, the 300M and the 1B found all 8, none wrong;
Whisper small, told English, 8 and one wrong; Whisper base 7 and two wrong.
- How soon, as the app hears it (`tools/dev/listen.mjs --stream`: the early
  readings of the piece going on, every 1.5 s, at the model's speed in a page
  on an M4; `--key` says how long after each reference was begun it was
  suggested, and whether, after autopilot's wait, it was on the output before
  the speaker was done with it). Autopilot was slow for verses read without
  their reference (a quote is known only after several of its words) and for
  words the early readings never agreed on: the 300M reads mixed Cebuano a
  little differently each time, and a word the reading window slid past
  waited for the pause ("ang mateo 633", ten seconds). Now a word the window
  leaves behind is taken as last read (`speech.ts EarlyReading`, shared by
  the worker and the tool), autopilot waits half a second (was 2 s), and a
  verse autopilot showed moments ago gives way at once to one said after it
  (a reference corrected as it's said). Reading before two readings agree
  added wrong suggestions and gained nothing; reading every second instead of
  1.5 s gained one verse, within the noise.
- With quotes shown: English, 12 of 21 on the output in time (11 before);
  Bisaya 8 of 8 (7 before); spoken references 8 of 9 and 6 of 6.
- NVIDIA's Nemotron Speech Streaming English 0.6B (sherpa-onnx, int8, 560 ms
  chunks), truly streaming: English 22 of 23 found and 20 of 21 in time; the
  Bisaya sermon 7 of 8, 6 in time. About 653 MB, English only, and several
  times our 300M's work (see below); a candidate for English-preaching
  churches in the desktop app.

**Nemotron, streaming** (2 November, `feature/nemotron`): NVIDIA's
Nemotron Speech Streaming English is a model to choose (Settings, Listening),
run in the page by our own streaming transducer (`transducer.ts`, on the same
ONNX Runtime, matching sherpa-onnx's text) rather than a second engine:
sherpa-onnx's own WebAssembly build is one thread, too slow for it. English
22 of 23 found, 20 of 21 on the output in time; the Bisaya sermon 7 of 8, 6
in time; about 0.35 s a second of speech in Chrome on an M4. The desktop app
runs it in the page for now; natively (about 0.1) is next.

**Other streaming models, tried on the two sermons** (2 November):
Nemotron English with 160 ms chunks (20 of 23 and 6 of 8 found: no sooner on
the output, and several times the work: 560 ms stays); Nemotron 3.5 (35
languages, no Tagalog or Cebuano; told English, 20 of 23 and 7 of 8, heavier;
told "auto", it heard the Bisaya sermon as Hindi; on the branch
`experiment/multilingual-transducer`); Moonshine Streaming medium and small
(English only, 15 and 14 of 23, and it makes up words in Cebuano). For
Bisaya the 300M stays best (8 of 8 on time); a streaming Cebuano model would
mean fine-tuning Nemotron's on Cebuano speech, as others have for Hausa,
Yoruba and Sinhala with about 150 hours.

**Whisper retired** (0.15): Nemotron hears English better and streams; for
Bisaya, Omnilingual does what Whisper couldn't. Its catalog entries, its
worker path, Transformers.js and its language choice are gone; its files left
in a browser's cache are deleted the next time a model loads.

**Listening in Presenter Companion** (0.16, `feature/companion-listening`):
every model runs natively in the companion, for the website and the desktop
app alike, and a page runs none: without the companion, no listening (Listen
says why). The page's WebAssembly and WebGPU paths, onnxruntime-web, and the
desktop app's own native runtime are gone. Measured on an M4 before choosing:
- Natively, 8-bit on the processor is fastest: the 300M 0.042 s a second of
  speech, the 1B 0.116, Nemotron's encoder 0.075. 16-bit natively and
  CoreML (the Mac's graphics and Neural Engine) are slower; CoreML falls
  apart on the 1B (8.6). WebGPU in Chrome, 16-bit: the 300M 0.028,
  Nemotron 0.131, but a browser's graphics chip is shared with the output.
- Words wrong against Gemini's transcripts: English, the 300M 11.8% (16-bit
  11.7%), the 1B 6.2%, Nemotron 12.6%; Bisaya, 41.2% (40.5%), 30.5%, 78.3%.
  Of the book names and numbers: English 71%, 87%, 92%; Bisaya 70%, 77%,
  88%. 16-bit isn't worth twice the download.
- Verses found: English (23 in the key), the 1B 23, Nemotron 22, the 300M
  21; Bisaya (8), the 1B 8, the 300M 8, Nemotron 7. The two together, the
  first to suggest each verse showing it: every verse of both sermons in
  time.
- Through the companion (its WebSocket, a utility process a model): 60 s of
  speech streamed a tenth of a second at a time in 4.9 s, the 1B's 10 s piece
  in 1.2 s; the page's round trip, under a millisecond. (Measured first while
  a game ran: four times slower.)

**Following the reading** (0.17, `feature/follow-reading`): a preacher
announcing "Second Peter chapter one, verses one through four" and reading
them through ("Partakers of the Divine Nature of God", my3bc.com, 27
September 2026) got the range up in about ten seconds, then nothing more by
default (quotes don't go up unless asked), and with quotes each verse 6–10 s
late, as ranges of two ("1:2-3") replacing the passage, one model missing
verse 2. Now the passage on the screen is followed as it's read (core's
`Following`): verses 2, 3 and 4 up 2.2, 0.7 and 0.8 s after each began (the
first of the 1B and Nemotron); the 300M alone 2.3, 2.0, 0.7. No move in the
nine minutes of preaching after the reading, nor on the Proverbs sermon. Also:
"seond peter", "verses 14" (one through four, run together) and a bare
"Peter" while 2 Peter is read are heard as meant.

**Ahead, and what "verse four" is of** (0.18, `feature/anticipate`): the next
verse of a passage being read goes up as the one before ends (its last words
heard), not once a few of its own are: on the 2 Peter reading, verses 2–4 up
between 1.7 s before and 0.7 s after each began with each model (they were
0.7–2.5 s after), and no move in the nine minutes after. A setting
("the next verse as one ends", on), since a preacher who stops between verses
to comment has the next one up already. "Verse four" alone is of the passage
on the screen however long it's been there (it was forgotten after five
minutes), and a chapter named lasts twenty minutes over an older one shown.
"Acts chapter 16 and verse 4 and 5" as the models wrote it in six voices ("ax
chapter", "exchapter", "tacts chapter", "16ixten", "1sixtee") and "Acts 16 and
verse 4" are heard; before, most of them weren't.

**The verse just read isn't the one after next** (0.18.1): reading 2 Samuel
23:1-7 ("The Lord Spake By Me", my3bc.com, 23 September 2026), verse 2 went up
as verse 1 ended ("…the sweet psalmist of Israel, said") and verse 3 half a
second later, while the preacher was still reading verse 2: the same sentence,
read again as it grew, had "of Israel said", which verse 3 begins with ("The
God of Israel said"). Words of the verse before no longer move it on. Each
verse of that reading now goes up as the preacher finishes the one before.

**Nemotron by how much it reads at a time** (0.20, `feature/nemotron-chunks`):
NVIDIA publishes the streaming Nemotron reading 80, 160, 560 and 1120 ms at a
time; all four are choices now, the model list grouped by kind (Omnilingual,
Nemotron, Together) and the ones Presenter Companion has downloaded already
marked. Measured on an M4, natively (seconds of work a second of speech, the
English key's 23 verses found, the Bisaya key's 8, verses 2–7 of 2 Samuel 23
up against when each began):
- 1120 ms: 0.077; 20 and 7; 1.0–1.8 s before, the last 0.4 s after;
- 560 ms: 0.136; 22 and 8; 1.4–1.9 s before;
- 160 ms: 0.25; 22 and 7; 1.3–2.2 s before;
- 80 ms: 0.63; 22 and 7; as 160 ms.
  560 ms stays the default: 1120 ms is for a slower computer, 160 ms gains about
  a third of a second for twice the work, and 80 ms nothing more.

**Lighter streaming models** (0.21, `feature/light-models`), offered to try
in a Light group; measured as above (work; English and Bisaya verses; English
words wrong; book names and numbers right):
- FastConformer 114M, 480 ms (NeMo's hybrid streaming multi, CC BY 4.0):
  0.035; 23 and 7 (and two wrong suggestions); 7.3%; 92.7%;
- Parakeet Realtime EOU 120M, 160 ms: 0.10–0.13; 22 and 7; 5.6%; 94.5%;
- against Nemotron 560 ms: 0.136; 22 and 8; 3.3%; 97.6%.
  Nemotron at 4 bits (MatMulNBits) was no smaller (679 MB) and no faster, and
  isn't offered. Parakeet needed the model started over at its end-of-speech
  token: otherwise it heard nothing after its first sentence.

**Read on past what's up** (0.21.1, `feature/read-on`): in "Honest
Conversation" (my3bc.com, 1 Peter 2:11-12) the preacher named 2:12, then said
"let's begin reading with verse eleven" and read 11 and 12; 2:11 stayed up
through verse 12 and his quoting it again: a single verse wasn't followed,
and a suggestion wasn't made again for two minutes, though off the screen.
Now the passage up is followed on into its chapter's next verses (by their
own words only, not ahead), the passage put up again to the verse read; a
suggestion is held back two minutes only while it's the last one; "verse
twelve of chapter two" is that chapter's, and "verses 17" (the 1B's "verses
one through seven") 1-7 alone too. Autopilot, replayed on the sermon (Nemotron,
the 1B, FastConformer, Parakeet alike): 2:12 up 2–4 s after it began (never,
before), 1 Peter 3:1-2 and 3:8-11, read on to unnamed, each verse up as
read. 2 Peter 1:1-4 and 2 Samuel 23:1-7 as before, nothing past them put up
while the preaching went on; the 1B now follows 2 Samuel 23 too (it had
put up 23:17). The keyed sermons' suggestions are unchanged.

**Clearer model setup** (0.22, `feature/ui-polish`): Settings → Listening
puts the model chosen first, with its state and one next step (Download and
test, Load and test, Test again) and a progress bar; the computer check
below it; the list only chooses. Presenter Companion says which models it
has loaded (`listening.loaded`), the page looks every 5 s while Settings is
open, and each model's last good test is kept on this computer
(`listenTested`). Also: History's tabs fold away (kept, `historyFolded`),
and a strip of slides scrolls sideways with a mouse's wheel.

**Verses by their words** (0.23, `feature/verse-search`): the Scripture
tab's box takes words as well as references (core's `VerseSearch`): every
word typed, the last as a beginning, accents and punctuation not counting,
the words in a row first, at most 50 shown. Typed only when what's in the box
isn't a passage or the beginning of a book's name.

**The planner, trimmed** (`feature/planner-review`): nothing goes live from
it (a Preview slide's double-click went live there, opening an output
window and writing the History); the History, keyboard shortcuts, the
companion app, "Set as logo" and Settings other than Account, Bible and
Appearance are the operator's only.

**A live video's controls** (0.24, `feature/media-controls`): over the Live
monitor, as a document's page tools: play and pause, to the start, a seek
bar with where it is and how long, and its sound; for the library's videos
(a media slide's, not a theme's background) and YouTube and Vimeo ones. The
output says where the video is (`media` on the output channel; YouTube's
infoDelivery, Vimeo's timeupdate), takes `media-seek`, and Live's monitor
follows it, muted (`MediaPlayback.ts`). A library video tries sound; refused
(a browser window nobody clicked), it plays muted and says so, and Turn the
sound on asks again.

**Still to do.**
- Which of the Light models (and Nemotron 1120 ms) to keep, once tried at the
  church.
- Parakeet TDT 0.6B v3, maybe: offline (read in pieces), no Cebuano.
- Bisaya sermons, recorded at the church, through `tools/dev/listen.mjs` and an
  answer key: the 1B's lead on Cebuano is from synthesized speech so far.
- Omnilingual 3B (native only, about 3 GB): Meta publishes it as PyTorch;
  converting it to ONNX is next. The 7B (about 25 GB at full precision) needs
  a computer with more memory than 24 GB to convert, and few church computers
  could run it.
- Speed on a modest Windows laptop (the Windows VM), in the companion.

**Others do this too**, for comparison: SmartVerses
([Capterra](https://www.capterra.com/p/10050638/SmartVerses/)), Pewbeam
([Product Hunt](https://www.producthunt.com/p/pewbeam)) and CiteVerse
([PeerPush](https://peerpush.com/p/citeverse)). EasyWorship itself doesn't
listen: its operator types the reference.

## 10. Documents as they are, and slides built around their words

**Planned** (28 October), not built; decisions 8 to 11 below are taken. It
replaces part of 4 and 8: how Word and PDF files are shown, and how the AI
makes slides.

**What's wrong with 4 and 8 as built.**
- A PowerPoint is shown as its slides. A PDF can be shown page by page, but a
  Word file can't: it is only mined for songs, slides or verses.
- The "Slides" choice for Word guesses one slide per heading or paragraph
  (`slidesFromDocument`). A parser can't know a document's structure.
- The AI plan (`PLAN_SYSTEM` in `apps/server/server.js`) asks for "a short
  heading and one to three short lines". That lets it shorten and reword the
  sermon, which is what it must not do.
- Verses the AI suggests come with no reason, so a reference it inferred
  can't be checked.

**What it should be.**
1. Any document can be shown as it is, page by page, like a PowerPoint.
2. The AI doesn't interpret the content. It only chooses which of the
   document's own words go on which slide, and in what structure. The slide
   text is always the document's exact words.
3. The AI finds the verses, including ones a parser can't (a book and chapter
   named in passing, a verse quoted without a reference), and says where in
   the document each came from.
4. Slides can be edited, and their look comes from templates, which the AI can
   help make.
5. The uploaded file is kept or only used to make slides: the operator's
   choice.

This applies to any document, not only sermons: a budget proposal, a program
or an announcement. Songs and verses are only suggested when the document is
a sermon.

### A. Pages: every document shown as it is (M)

**Done** (28 October, `feature/document-pages`), as planned below, with
these details:
- LibreOffice runs in the browser as planned, in a hidden frame opened for one
  conversion and removed after. Its files are served from clawd, not
  ZetaOffice's CDN, whose free terms aren't stated. `tools/dev/office-files.mjs`
  pins them by SHA-256.
- Pages are drawn 2880 pixels across, as WebP, so zooming in stays sharp.
- Live scrolls and zooms a page from a small toolbar on the Live monitor. The
  wheel scrolls it, a drag moves it, and a pinch or Ctrl-scroll zooms it.
- A PowerPoint file asks: slides to edit (as before) or pages, exactly as
  designed.
- Lyric sheets moved to their own import under Songs ("From a lyric
  sheet…"), so the document dialog doesn't offer songs.

- **PDF:** already drawn page by page with pdf.js (`addPdfPages`).
- **Word:** converted to PDF _in the browser_ with LibreOffice compiled to
  WebAssembly ([ZetaOffice](https://zetaoffice.net/), driven by
  [zetajs](https://github.com/allotropia/zetajs), MIT; LibreOffice itself is
  MPL-2.0), then drawn the same way. No server, and it works offline once
  loaded.
  - **Tried on 28 October** (zetajs's convertpdf demo, headless Chrome 156):
    - the download is 52 MB, brotli-compressed;
    - it is ready in about 13 seconds;
    - a Word file became a PDF in 0.4 seconds.
  - The service worker would cache the files like the rest of the app, so it
    loads from the computer after the first time. The files can be served from
    clawd instead of ZetaOffice's CDN. The free CDN build is dated May 2025.
  - **Isolation:** WebAssembly LibreOffice needs `SharedArrayBuffer`, which
    needs a cross-origin-isolated page. The usual headers (COOP/COEP) would
    block the YouTube and other players in the operator and the output.
    Instead, LibreOffice runs in a hidden frame of its own (`office.html`)
    with Chrome's `Document-Isolation-Policy: isolate-and-credentialless`
    (Chrome 137 and later). That isolates the frame alone, and the operator
    talks to it with `postMessage`.
    - Tried: in Chrome 156 the frame was isolated, the operator page was not,
      and a YouTube player beside it still loaded.
    - The desktop app's Electron 45 is a later Chrome, so it works there too.
    - Firefox and Safari don't have this header yet. There, Word pages ask for
      Chrome or a PDF.
  - **Not chosen:** LibreOffice on clawd through
    [Gotenberg](https://gotenberg.dev/) (its arm64 image exists). It would be
    one more service, and Word pages would need the internet. It stays the
    fallback if the browser route fails on the church's computers.
  - **Risks:**
    - Word's fonts (Calibri, Cambria) are replaced by fonts of the same widths,
      so a page can end in a slightly different place than in Word.
    - The memory a low-end laptop needs is untested.
    - ZetaOffice is in beta.
- **PowerPoint as is:** the same conversion gives a .pptx's exact look as
  pages. That covers charts, tables, SmartArt and effects, which the current
  import (`readPptx`) leaves out. The current import stays for slides to edit.
- **Rejected:** rendering Word in the browser with
  [docx-preview](https://github.com/VolodymyrBaydalka/docxjs). Its pages are
  approximate (it isn't pixel-perfect and breaks pages mostly where Word marked
  them), and it can't do PowerPoint.

**Portrait pages on a wide screen (decided).** An A4 or Letter page shown
whole on a 16:9 screen is a narrow column about a third of the width, too
small to read. So:
- A portrait page is shown **full width** by default: it fills the screen's
  width, and the top of the page shows first.
- The operator can **scroll and zoom** it while it is live, and the output
  follows. Zooming out shows the whole page.
- Landscape pages (slides saved as PDF) are shown whole.

### B. The AI builds slides around the document's words (M)

**Done** (28 October, `feature/ai-slides`), as planned below:
- Word and PDF imports offer two choices: pages, or "Slides and verses
  (AI)". The main menu has "Slides and verses from a document…" for a file
  or pasted text.
- The AI answers with block numbers only, and the server drops numbers the
  document hasn't. Headings are sentences from the text.
- Each verse shows the sentence it came from and how it came up. Verses go
  into the schedule as scripture items, in the order mentioned.
- Removed: the slide guesser (`slidesFromDocument`), the verse finder
  (`findReferences`), and the "Bible passages" choice.
- Tried on 28 October with the real Claude, on a Cebuano and English sermon
  without headings. It took 13 seconds, every slide was word for word, and it
  found Romans 8:38-39 (named), Romans 5:8 and Psalm 23:4 (quoted, one of
  them in Cebuano) and John 13:34 (cited).

**Exact wording, by construction.**
1. The browser splits the document into numbered blocks: each paragraph, and
   each sentence in it (with `Intl.Segmenter`), keeping headings, bold lines
   and list items. Tables are kept whole and marked as tables.
2. The AI gets the numbered blocks and answers with numbers only:
   - the slides, in order;
   - each slide's kind (title, point, text, verse, page);
   - the blocks on each slide.
3. The server rejects any number that isn't in the document. The app then
   builds each slide's text from those blocks.

The AI never writes slide text, so it can't change a word. Splitting a long
paragraph to fit the screen is done by the app's own fitting, not by the AI.
This works through the CLI's `--json-schema` now and the same way through the
API later.
- The API's Citations feature, which also quotes exactly, was considered. It
  can't be combined with structured outputs (the API returns a 400), and the
  CLI doesn't expose it.

**Structure.** When the sermon is well structured, the AI follows its
headings. When it isn't, the AI groups the sentences into points: it chooses
which sentences make up each point and in what order, but not the words.

**Headings (decided).** When a point has no heading of its own in the
document, the AI picks the sentence from the text that states the point. The
AI never writes a heading.

**Verses.**
- For each verse, the AI gives the reference and the number of the sentence
  that led to it. It also says how the verse came up: given as a reference,
  named in passing ("Paul tells the Romans in chapter 8…"), or quoted without a
  reference.
- The app checks every reference with `parsePassage` against the church's
  Bible. The verse text always comes from that Bible, never from the AI.
- The review shows each inferred verse next to the sentence it came from, so
  the operator can judge it.
  **Where verses go (decided):** in the schedule, as now. Each verse is a
  scripture item, in the order the document mentions them.

**What it replaces.** The hand-written parsers go (decided):
- the slides part of `PLAN_SYSTEM`, and the AI's free-text `slides`;
- the "Slides" choice for Word (`slidesFromDocument`).

Still to confirm:
- **The verse finder** (`findReferences`): it goes too, with the AI finding
  every verse, or it stays as a hint to the AI and for use with no internet.
- **Importing a lyric sheet into songs** (4): it stays, since a lyric sheet is
  structured on purpose, or the AI does that too.

The song suggestions and the service order from 8 stay for sermons.

**Tables** (a budget proposal): the Word reader flattens a table into loose
paragraphs, so a table goes onto a page slide (A), shown as drawn, not as
text.

### C. Editing presentations (M–L)

**Done: the app's own editor** (28 October, `feature/presentation-editor`),
PowerPoint-like, for any presentation:
- the slides down the side: add, copy, move, delete, or drag to reorder;
- the slide large in the middle: click a box, drag it, pull its handles,
  double-click a text box to type in it; Tab goes to the next box, Delete
  removes it, the arrows nudge it;
- on the right: the text box's font, size, colour, alignment and words, a
  picture's file, and the slide's background;
- undo and redo for everything, and a new presentation from scratch.

**Done, too: editing a kept Word or PowerPoint file in LibreOffice**
(`feature/office-editor`). A presentation's menu has "Edit the original in
LibreOffice", which opens LibreOffice's own Writer or Impress over nearly
the whole window, in the browser. Save keeps the edited file, and the pages
(or a PowerPoint deck's slides) are made from it again. It opened in under
two seconds once LibreOffice was cached.

**Later: edited in PowerPoint or Word** (`feature/powerpoint-mac`), where
the companion app runs (on a Mac for now). "Edit in PowerPoint" (or Word)
opens the file there, in front, under its own name; each save there comes
back and is kept, with a PDF the app exports of it to draw the slides or
pages again. Done closes it, the app asking about unsaved changes. Without
the companion, LibreOffice in the browser edits as before. A PDF is shown,
not edited: neither edits one.

**Does LibreOffice offer this?** Yes, in two ways:
- **[Collabora Online](https://www.collaboraonline.com/code/) (CODE)** is
  LibreOffice's editor in the browser. It is a Docker image that edits Word and
  PowerPoint files, needs about 1–1.5 GB of memory plus about 100 MB per open
  document, and needs a WOPI host: a file-serving API we would write.
- **[ZetaOffice](https://zetaoffice.net/)** is the same LibreOffice that
  converts Word in A, here with its windows: Writer and Impress, drawn in a
  canvas in the browser. It needs no server and loads in the same isolated
  frame. Its editing UI hasn't been tried here yet.
- **What both edit:** the _file_ (Word, PowerPoint), not this app's
  presentations.

**Proposed: two editors, each for what it edits.**
- **A kept Word or PowerPoint file:** "Edit" opens it in LibreOffice in the
  browser (ZetaOffice). When it is saved, the file is kept and its pages are
  drawn again. Nothing to build but the frame and the save.
- **Slides made by the app** (AI slides, imported PowerPoint slides, blank
  presentations): the app's own editor, below. Exporting them to .pptx for
  LibreOffice and importing them again would lose what `readPptx` leaves out,
  and the templates in D.

**The app's own editor.** A presentation slide is small: a
background, text boxes and pictures (`PresentationSlide` in
`packages/core/src/model.ts`). The theme editor already moves and resizes
boxes. The editor would have two views:
- **Outline:** each slide's text. Edit it, reorder slides, split or join
  them, change a slide's kind.
- **Slide:** move and resize boxes, and set the background, fonts and
  pictures.

It works on generated decks, PowerPoint imports and blank presentations.
Edits to the text of a generated slide are kept, but that slide is then
marked as no longer the document's exact words.

### D. Templates (M)

**Done** (28 October, `feature/templates`), as planned below:
- There are four built-in templates. The Themes tab has a "Slide templates"
  section, with a default.
- Templates can be made in the theme editor (the heading and the text, each
  placed and styled), taken from a PowerPoint deck's look, or made by AI from
  a description. Since 30 October, templates are made and edited in
  LibreOffice instead: an example slide of each kind, read back by its
  boxes' names (`core/templateFile.ts`).
- AI slides and new presentations start in the default template. The AI
  dialog changes it before the slides are made; after that, a deck's look is
  changed in LibreOffice (the app's own presentation editor was removed).
- Tried with the real Claude: "Dark blue and gold, calm, for Advent" gave gold
  Georgia headings on a midnight-blue gradient, all within the schema.

A template is the look of a deck:
- a background (a colour, gradient, picture or video);
- fonts and colours;
- a layout for each slide kind: title, point, text, verse, page.

Because a generated deck keeps each slide's kind and source blocks, a new
template can be applied at any time, and the deck is laid out again without
losing its words.

**Where templates come from:**
1. **Built in:** three or four plain ones, made here.
2. **From the church's own PowerPoint:** `readPptx` already reads the master
   and layouts, so a .pptx's look can become a template.
3. **Made by the AI:** from a description ("dark blue, calm, for Advent") or
   the church's logo. Its answer stays inside a schema: fonts from the app's
   list, colours, a picture from the library, and the preset layouts. It
   can't produce free-form styling. It is previewed on sample slides before
   saving.

### E. Keeping the uploaded file or not (S)

**Done** with A: a checkbox, on by default, for pages and PowerPoint slides.
A kept original can be downloaded from the presentation's menu.

A choice on every import:
- **Keep the document** (the default when it is shown as pages):
  - the original file is kept in the library under `Documents/`, with its
    drawn pages;
  - both sync to the other computers through the `media` store, which takes
    files up to 1 GB each;
  - the pages can be shown again later, and the slides made again with
    another template.
- **Only use it to make slides:**
  - neither the file nor its pages are stored; only the generated slides are;
  - on clawd, the AI helper keeps no copy (`--no-session-persistence`);
  - on the API, Anthropic's retention terms apply.

### Order

1. **A**, pages, with LibreOffice in the browser: useful on its own, and B
   and D build on it.
2. **B**, with one built-in template: the AI slides and verses.
3. **C**, the editors: LibreOffice for kept files, then the app's own.
4. **D** in full: templates from PowerPoint, and made by the AI.
5. **E**, alongside A: it is mostly a checkbox and a folder.

**Not verified:**
- how well LibreOffice keeps Word's page breaks on real sermon files;
- ZetaOffice's memory on the church's laptop;
- its editing UI, and saving from it.

## A new name: choices

"Presenter" is a working title, and the product can't use "EasyWorship" (a
trademark). Pick one of these, or another:

| Name          | Meaning                                                                             | For it                                                             | Against it                                              |
| ------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| **Suga**      | "Light, lamp" in Bisaya                                                             | Short, local, easy to say; no software of this kind found using it | Unfamiliar outside the Visayas; also a Japanese surname |
| **Lampstand** | It gives light; "a lamp unto my feet" (Psalm 119:105); the lampstands of Revelation | Clear in English, memorable; none found                            | Longer                                                  |
| **Kahayag**   | "Light" in Bisaya                                                                   | Local, meaningful; none found                                      | Harder to spell for non-Bisaya speakers                 |
| **Ambo**      | The stand Scripture is read from                                                    | Very short; none found                                             | A church word not everyone knows                        |
| **Lectern**   | The reading stand                                                                   | Clear                                                              | A common word, hard to protect as a mark                |
| **Antiphon**  | Sung responses                                                                      | Fits songs                                                         | Obscure                                                 |
| **Awit**      | "Song" in Filipino and Cebuano                                                      | Local, short                                                       | The Awit Awards (Philippine music awards) use it        |
| **Selah**     | The pause word of the Psalms                                                        | Well known                                                         | Likely used by many unrelated apps                      |

"Tanglaw" ("beacon" in Tagalog) is already a Filipino devotional app by CBN
Asia ([CBN Asia](https://www.cbnasia.org/blog/2023/03/30/download-tanglaw-the-first-filipino-devotional-app-in-audio-and-text-format/)),
so it is left out.

The searches found no church presentation software using the names above. That
is thin evidence: check trademarks (IPOPHL in the Philippines), domains and app
stores before choosing.

**What a rename changes, and what it must not.** The name a person sees is
cheap to change. The identifiers below are not: changing them loses data or
breaks sign-ins, so they stay "presenter" whatever the name.

| Identifier                                                                        | Where                                                                   | What changing it would do                                                                                                                                         |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Electron's user data folder                                                       | named after the app (`productName` in `tools/release/package-desktop.mjs`)      | The desktop app would start with an empty library. Pin the old folder before renaming.                                                                            |
| The `app://presenter` origin                                                      | `apps/desktop/main.ts`                                                  | The desktop app's IndexedDB and localStorage belong to it.                                                                                                        |
| The bundle ID `io.github.japhethlg.presenter`                                     | `tools/release/package-desktop.mjs`                                             | macOS would treat the renamed app as a different app.                                                                                                             |
| The server address `…/presenter/`                                                 | stored by every signed-in app; the library's owner key is `name@server` | A new address would sign everyone out, and the web version would download the library again. Keep `/presenter/` working for good, even if a new address is added. |
| IndexedDB `presenter`, localStorage `presenter.*`, the channel `presenter-output` | `store.ts`, `sync.ts`, `platform.ts`                                    | These can simply stay as they are.                                                                                                                                |

## Decisions

Taken on 28 October 2026:

1. **The name:** choices above; still to pick.
2. **Access:** the app is for one church. The songs page is public with every
   song (5); the church's account signs in there to add and edit songs. The
   planner is behind the church's account (6), since editing can't be open to
   anyone. The account mainly keeps people who aren't admins from changing the
   data.
3. **AI:** for testing, the Claude Code CLI on clawd, though the terms (8)
   rule the subscription out for serving others. It moves to an API key (a
   Claude key, a few dollars a year, or a Gemini key on the free tier) before
   others use it.
4. **Licensing (YouTube, other videos):** not a concern; the app is for local
   churches. Any link is supported (7).
5. **Old .doc files:** not supported (4).
6. **Lyrics for the choir:** no licence checks for now (5).
7. **CCLI:** not needed. The CCLI number and the CCLI report are gone from the
   app.

For 10, taken on 28 October:

8. **Portrait pages:** full width by default, scrolled and zoomed while live.
9. **Headings the document doesn't have:** a sentence from the text, chosen
   by the AI. The hand-written parsers for slides go.
10. **Verses:** in the schedule, as scripture items.
11. **Word pages:** LibreOffice in the browser (ZetaOffice), not on the
    server, if it holds up on the church's computers.

## Not verified

- The vendor's Cebuano word error figure for Whisper (40%), and the claims
  of SmartVerses, Pewbeam and CiteVerse.
- Which languages Chrome recognises on the device, and how fast Whisper or
  Moonshine run on a low-end laptop.
- Whether the desktop app's `app://` pages send a `Referer` YouTube accepts.
- How each AI model handles Cebuano sermons.
- Gemini's current free limits (reports disagree after mid-2026).
- How Facebook, TikTok and Instagram embeds behave in a full-screen output
  window: their docs are thin, and reports conflict.
- Whether an installed web app on Safari still loses its data after seven
  days.
- The name searches, which can't rule out a trademark.

## Sources

- Offline web apps:
  [vite-plugin-pwa](https://vite-pwa-org.netlify.app/),
  [web.dev on storage](https://web.dev/storage-for-the-web),
  [Search Engine Land on Safari's 7-day cap](https://searchengineland.com/what-safaris-7-day-cap-on-script-writeable-storage-means-for-pwa-developers-332519),
  [WebKit bug 232302](https://bugs.webkit.org/show_bug.cgi?id=232302)
- YouTube error 153 and the Referer:
  [Simon Willison](https://til.simonwillison.net/youtube/fixing-153-embed),
  [University of Michigan](https://teamdynamix.umich.edu/TDClient/30/Portal/KB/Article/14491/Fixing-YouTube-Player-Error-153-with-Referrer-Policy-Settings)
- Other video sites:
  [Facebook Embedded Video Player](https://developers.facebook.com/docs/plugins/embedded-video-player/),
  [TikTok embed player](https://developers.tiktok.com/docs/en/embed-player),
  [Dailymotion player](https://developers.dailymotion.com/player/),
  [Instagram oEmbed](https://developers.facebook.com/documentation/instagram-platform/oembed)
- AI providers:
  [Claude Code legal and compliance](https://code.claude.com/docs/en/legal-and-compliance),
  [Gemini CLI quotas](https://geminicli.com/docs/resources/quota-and-pricing/),
  [Tembo on Gemini CLI pricing](https://www.tembo.io/blog/gemini-cli-pricing),
  [Google AI forum on headless use](https://discuss.ai.google.dev/t/headless-agy-runs-launched-by-a-script-from-another-ai-coding-tool-within-the-additional-terms/185494),
  [Antigravity pricing](https://antigravity.google/pricing),
  [OpenCode CLI](https://opencode.ai/docs/en/cli),
  [Simon Willison on Gemini's terms](https://simonwillison.net/2024/Oct/17/gemini-terms-of-service)
- Showing videos and lyrics in church (kept for reference; decided not a
  concern):
  [CCLI's blog, via MediaShout](https://mediashout.com/?p=13870),
  [Copyright Lately on embedding](https://copyrightlately.com/sdny-social-media-embedding/)
- Speech recognition:
  [Whisper's languages](https://www.mintlify.com/openai/whisper/concepts/languages),
  [ElevenLabs on Cebuano](https://elevenlabs.io/speech-to-text/cebuano),
  [MDN: processLocally](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally),
  [Transformers.js v3](https://www.huggingface.co/blog/transformersjs-v3),
  [Moonshine in the browser](https://huggingface.co/spaces/moeru-ai/moonshine-web-vue/blob/5859316182b3690c6cb41d707ac2d5e7a2a3b86a/README.md),
  [browser speech recognition in 2026](https://offlinetts.com/blog/browser-speech-recognition-whisper-comparison/)
- Verse detection products:
  [SmartVerses](https://www.capterra.com/p/10050638/SmartVerses/),
  [Pewbeam](https://www.producthunt.com/p/pewbeam),
  [CiteVerse](https://peerpush.com/p/citeverse)
- Documents:
  [mammoth.js](https://github.com/mwilliamson/mammoth.js),
  [pdf.js](https://mozilla.github.io/pdf.js/),
  [Gotenberg](https://gotenberg.dev/),
  [zetajs](https://github.com/allotropia/zetajs),
  [Document Isolation Policy](https://developer.chrome.com/blog/document-isolation-policy),
  [docx-preview](https://github.com/VolodymyrBaydalka/docxjs),
  [Collabora Online CODE](https://www.collaboraonline.com/code/),
  [ZetaOffice](https://zetaoffice.net/),
  [Claude citations](https://platform.claude.com/docs/en/build-with-claude/citations)
- Names:
  [CBN Asia's Tanglaw](https://www.cbnasia.org/blog/2023/03/30/download-tanglaw-the-first-filipino-devotional-app-in-audio-and-text-format/)
