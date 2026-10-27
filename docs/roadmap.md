# Roadmap: features to explore

Researched 28 October 2026. Nothing here is built yet. Each feature says what
it would mean in this app, where it fits the code, its size, its risks and what
it depends on. Sizes are rough: **S** is about a day, **M** a few days, **L** a
week or more.

## The ranking

| #  | Feature | Size | Why it sits here | Depends on |
| -- | ------- | ---- | ---------------- | ---------- |
| 0  | [Old versions tolerate new content](#0-old-versions-tolerate-new-content) | S | Every feature below adds data an older app must not crash on | nothing |
| 1  | [History of what was shown](#1-history-of-what-was-shown) | M | High value every Sunday, no outside services, and the CCLI usage report comes with it | 0 |
| 2  | [Links on songs](#2-links-on-songs) | S | Small, and the choir page and playing links build on it | 0 |
| 3  | [Documents: .docx and PDF](#3-documents-docx-and-pdf) | M | Lyric sheets into songs, notes into slides, sermon references into scripture, all without AI | nothing |
| 4  | [Limited access](#4-limited-access-the-foundation-for-other-pages) | M | The choir and planner pages need it, and it must be enforced by the server | nothing |
| 5  | [Songs page for the choir](#5-songs-page-for-the-choir) | M | The first page a non-operator uses | 2, 4 |
| 6  | [Planner page for pastors](#6-planner-page-for-pastors) | M | Lets others prepare schedules without touching the live controls | 4 |
| 7  | [Picture and video links, played in a service](#7-picture-and-video-links-played-in-a-service) | M–L | Useful, but needs internet at church, and licensing is unclear | 0, 2 |
| 8  | [AI: a schedule and slides from a sermon](#8-ai-a-schedule-and-slides-from-a-sermon) | M | Smaller than it looks once document import finds the verses | 3 (and 6 to use it from the planner) |
| 9  | [Listening for verses](#9-listening-for-verses-an-experiment) | L | Nice to have; speech recognition for Bisaya is the open question | an experiment first |
| —  | [A new name](#a-new-name-decide-now) | S | Independent of the rest; cheap only if decided before more people install the app | a decision |

"Multi domain" is read here as separate pages on the same server: the operator
(today), a choir songs page (5), a planner page (6), and the phone remote. The
remote exists, but only in the desktop app, on its local network
(`apps/desktop/remote.js`). Separate subdomains are possible later through
Caddy; the API stays the same.

## 0. Old versions tolerate new content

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

## 1. History of what was shown

**What it means.** A log of what went live, in which service, and when, kept
on the server for the whole account. It's useful for:
- "What did we sing last Sunday?";
- not repeating songs too often;
- CCLI song-usage reporting. EasyWorship has this (`PrintSongActivity`,
  `SaveSongActivity` in [features.md](features.md)).

**Changed or deleted content.** Each entry stores what was shown at the time,
not a link to it, so later edits and deletes don't rewrite the past:
- a song: title, author, CCLI number, copyright, and the lines of the slides
  shown;
- scripture: the Bible's name and abbreviation, the passage, and the verse text;
- media: the path and the file's hash;
- a presentation: its title and the slide labels.

The history then shows "changed since" (the song's lines differ now) or
"deleted" (the record is gone). It can still show the words as they were.

**Where it fits.**
- A new store `history` (IndexedDB plus the server, like `songs`). Entries are
  only ever added.
- The entry is written in `useOperator.ts` when an item goes live, and updated
  with the slides shown when the item leaves Live.
- A "History" view in the main menu: by date, then by service. Each entry can
  be added to the schedule again.
- A CCLI report: songs with their CCLI numbers and counts for a period, saved
  as CSV.
- The server never deletes files on its own ([architecture.md](architecture.md)),
  so a picture in the history stays viewable. If cleanup of server files is
  ever added, history must count as a use.

**Risks.** Few. A device's clock decides the time. Entries are small.

## 2. Links on songs

**What it means.** A song can carry links: a YouTube recording, a rehearsal
track, a chord chart, the choir's own upload. The choir page (5) shows them;
the operator can open them.

**Where it fits.**
- `Song` in `packages/core/src/model.ts` gets `links?: { label: string; url: string }[]`.
- The song editor gets a Links field.
- In Preview, "Open link" opens it in the browser.
- YouTube links show the video's thumbnail.
- EasyWorship imports don't have links; a re-import keeps them, as it keeps
  other edits (`edited`).

**Choir uploads.** Audio files would join the library under `Audio/`. The
media store already keeps any file type, but the app only shows pictures and
videos today.

**Risks.** Old clients dropping the field when they save (0 fixes it).

## 3. Documents: .docx and PDF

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
- **Old .doc files:** no reliable reader works in the browser.
  [word-extractor](https://www.npmjs.com/package/word-extractor) is Node-only
  and last updated in 2021. The options are to convert on the server with
  LibreOffice (a container of several hundred MB), or to ask people to save as
  .docx. Google Docs can be downloaded as .docx.

**Risks.** Word documents vary a lot. Imports should open in the song editor
or a preview to check before saving.

## 4. Limited access: the foundation for other pages

**Problem.** Today a sign-in can do everything. Any token can write every
store, read every change (`/api/changes`) and every file of the account. A
choir member or a visiting pastor would need the account's password and could
change or delete anything. Hiding buttons in a page is not protection; the
server has to enforce the limits.

**Two ways** (a decision for later):
- **Share links.** The account owner makes a link, such as "Choir: songs, read
  only" or "Pastor Mark: schedules". Each link holds a token with a scope, can
  be revoked, and needs no password. This is simple, and fits a small church.
- **Members with roles.** Each person gets their own account in the church's
  organization, with a role. This is better for many people and shows who
  changed what. It's bigger: invitations, roles, and a shared library in place
  of one account's library.

The recommendation is share links first.

**Where it fits.**
- `apps/server/server.js`:
  - tokens gain a `scope`: the stores the token can read, and the stores it can
    write;
  - `putDocs` refuses writes outside the scope;
  - `/changes` returns only the stores in scope;
  - `/files` serves only files that a readable record names.
- The account page in Settings lists the links, makes new ones and revokes
  them.
- The phone remote could later work for the web version too, as a scope that
  sends commands through the server. Today it is desktop-only and works only on
  the local network.

**Risks.** The `/files` check needs an index from file to the records that name
it. A mistake here leaks the library, so the server tests must cover every
scope.

## 5. Songs page for the choir

**What it means.** A separate page, for example `/presenter/songs`, made for
phones:
- search;
- the collections;
- a song's words in large type;
- its links (2).

It works offline once opened: an installable web app with a service worker. It
is opened from a share link with a read-only scope for songs. The link can be
limited to chosen collections ("Choir"), not the whole library.

**Sharing song data with another church** is a separate need: export and
import a standard format. Two options:
- [OpenLyrics](https://docs.openlyrics.org/) XML (OpenLP and others read it);
- ChordPro.

The schedule file (`*.schedule.json`) already carries songs and could be the
first step.

**Licensing.** CCLI's Church Copyright License covers printing lyrics for the
congregation. The sources found don't say directly whether digital copies for
choir members are covered. Check the CCLI licence terms for the country. The
page should show each song's copyright and CCLI line.

## 6. Planner page for pastors

**What it means.** A page such as `/presenter/plan` for building schedules:
- pick songs, scripture, media and presentations;
- write notes;
- reorder.

It has no Live, output or alerts. A share link scoped to "read the library,
write schedules" opens it. The operator sees the changes through sync, as
another computer's changes arrive now. It's also where the AI planner (8) would
live.

**Risks.** A schedule is synced as one record, and the newer change wins. If a
pastor and the operator edit the same schedule at once, one person's change is
lost. Options:
- merge item by item;
- lock a schedule while it is live;
- tell the planner it changed elsewhere and offer to reload.

The last is the simplest.

## 7. Picture and video links, played in a service

**Pictures from a link.** Download a copy into the library when the link is
added, so it works offline and doesn't change under you. Browsers often can't
fetch another site's picture (CORS), so the server would fetch it. That server
fetch must:
- allow only http and https;
- cap the size;
- refuse local and private addresses, so it can't be used to reach other
  services on the server.

**Video files from a link** (an .mp4): the same, downloaded into the library.

**YouTube and Vimeo** can't be downloaded (it's against their terms), so they
are embedded:
- **A new kind of media item.** It holds the link. The output plays it through
  YouTube's IFrame Player API. Preview, Live and the thumbnails show the video's
  still picture, not more players: three players would play the sound out of
  step.
- **Controls.** The operator plays and pauses it over the output channel,
  which carries the live state today.
- **Sound.** Browsers block autoplay with sound in a window nobody has clicked;
  the output already asks for a click to fill its screen. The desktop app can
  turn the block off (Electron's `autoplayPolicy`).
- **Error 153.** YouTube now refuses embeds that don't send a `Referer`. The
  web version sends one. The desktop app serves its pages from `app://presenter`,
  which may send none, so it may have to set one itself
  ([Simon Willison on error 153](https://til.simonwillison.net/youtube/fixing-153-embed)).
- **Limits.** It needs internet at church. Ads can appear. Videos whose owners
  turned off embedding won't play.
- **Licensing.** CCLI's guidance is to show YouTube videos only from official
  channels, with the owner's permission
  ([CCLI's blog, via MediaShout](https://mediashout.com/?p=13870)). Courts
  disagree on whether embedding is a public display
  ([Copyright Lately](https://copyrightlately.com/sdny-social-media-embedding/)).
  The app should say so where a link is added.

**Where it fits.**
- `Fill` and `ScheduleItem` in `model.ts`;
- `SlideView.tsx` and `TransitionStage.tsx` for the output;
- a picture-link input next to "Add pictures and videos…";
- step 0 must be out first.

## 8. AI: a schedule and slides from a sermon

**What it means.**
1. The pastor uploads a sermon (.docx, PDF or text), in the planner or the
   operator.
2. The references are found with no AI (3).
3. Claude adds what a parser can't:
   - slides for the main points and key quotes;
   - songs from the library that fit the theme (it gets their titles, tags and
     first lines, not whole lyrics);
   - an order for the service.
4. The result is a proposed schedule and presentation for review. Nothing is
   added until someone accepts it.

**How.**
- The server calls the Claude API; the API key never reaches a browser.
- A limit per account per month keeps the cost bounded.
- Claude reads PDFs directly as documents, so the server doesn't have to
  extract text.
- Structured outputs return the proposal as JSON matching the app's types.

**Cost.** These are estimates of tokens; the prices are the list prices on
28 October 2026.

| Model | Price per million tokens (in / out) | A long sermon (about 10,000 tokens in, 3,000 out) |
| ----- | ----------------------------------- | ------------------------------------------------- |
| Claude Opus 5.5 | $4 / $20 | about $0.10, plus its thinking |
| Claude Haiku 5.5 | $0.10 / $0.50 | well under a cent |

Which model to use is a decision. Opus 5.5 is the default choice for quality.

**Risks.**
- The sermon text goes to Anthropic: a decision for the church.
- Claude's handling of Cebuano sermons should be tested on real ones before
  relying on it.
- Song suggestions are only as good as the library's tags.

## 9. Listening for verses: an experiment

**What it means.** While the preacher speaks, the app hears "turn with me to
John 3:16" (or "Juan 3:16", or a quoted verse) and shows a suggestion beside
Preview. One click previews it; it never goes live by itself.

**The pipeline.**
1. Microphone.
2. Speech recognition.
3. A reference finder:
   - the book names `findBook` knows, in English and Cebuano;
   - spoken numbers in English, Spanish and Cebuano ("three sixteen", "tres
     dies y seis", "kapitulo tres bersikulo disisais");
   - and, for verses quoted without a reference, matching the words against the
     Bible's text.
4. The suggestion.

**The hard part is Bisaya.**
- Whisper lists Tagalog but not Cebuano
  ([Whisper's languages](https://www.mintlify.com/openai/whisper/concepts/languages)).
- A vendor reports Whisper large v3 at about 40% word error on Cebuano
  ([ElevenLabs](https://elevenlabs.io/speech-to-text/cebuano); unverified,
  and it sells a competitor).
- Sermons that mix English and Bisaya may still give usable references, since
  references are often said in English or Spanish numbers. Only a test will
  tell.

**Ways to recognise speech on the device.**

| Option | What is known |
| ------ | ------------- |
| Chrome's Web Speech API, run on the device (`processLocally`) | Experimental; the list of languages isn't documented ([MDN](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally)). Without it, Chrome sends the audio to Google. |
| Whisper tiny or base, or Moonshine, in the browser through [Transformers.js](https://www.huggingface.co/blog/transformersjs-v3) | Uses WebGPU, or the slower WASM. Moonshine is English-only, about 6–61 MB. Whisper needs the audio cut into chunks. Speed on a low-end church laptop is unknown. |
| [whisper.cpp](https://github.com/ggerganov/whisper.cpp) in the desktop app | Native, so likely the fastest on modest hardware. |
| Speech recognition in the cloud | Some services claim Cebuano. It costs money, needs internet, and the audio leaves the building. |

**Others already do this**, and could be tried for comparison: SmartVerses
([Capterra](https://www.capterra.com/p/10050638/SmartVerses/)), Pewbeam
([Product Hunt](https://www.producthunt.com/p/pewbeam)) and CiteVerse
([PeerPush](https://peerpush.com/p/citeverse)). Their accuracy claims are
unverified.

**The experiment, before any UI.**
1. Record three or four sermons at the church.
2. Run them through two or three of the options above, offline.
3. Count references caught, missed and falsely raised.

Build only if the numbers are good on Bisaya sermons.

## A new name: decide now

"Presenter" is a working title, and the product can't use "EasyWorship" (a
trademark). The name a person sees is cheap to change. The identifiers below
are not: changing them loses data or breaks sign-ins, so they stay
"presenter" whatever the name.

| Identifier | Where | What changing it would do |
| ---------- | ----- | ------------------------- |
| Electron's user data folder | named after the app (`productName` in `tools/package-desktop.mjs`) | The desktop app would start with an empty library. Pin the old folder before renaming. |
| The `app://presenter` origin | `apps/desktop/main.js` | The desktop app's IndexedDB and localStorage belong to it. |
| The bundle ID `io.github.japhethlg.presenter` | `tools/package-desktop.mjs` | macOS would treat the renamed app as a different app. |
| The server address `…/presenter/` | stored by every signed-in app; the library's owner key is `name@server` | A new address would sign everyone out, and the web version would download the library again. Keep `/presenter/` working for good, even if a new address is added. |
| IndexedDB `presenter`, localStorage `presenter.*`, the channel `presenter-output` | `store.ts`, `sync.ts`, `platform.ts` | These can simply stay as they are. |

**Suggestions.** The searches found no church presentation software using
these names. That is thin evidence: check trademarks (IPOPHL in the
Philippines), domains and app stores before choosing.

- **Lampstand.** It gives light; "a lamp unto my feet" (Psalm 119:105); the
  lampstands of Revelation. Clear and memorable. The first suggestion.
- **Ambo.** The stand Scripture is read from. Short, but a church word not
  everyone knows.
- **Lectern.** Clear, but a common word that is hard to protect as a mark.
- **Antiphon.** Sung responses. Fitting for songs, but obscure.
- **Awit.** "Song" in Filipino and Cebuano. Local and short, but the Awit
  Awards (Philippine music awards) already use it.
- **Selah.** Well known from the Psalms, and so likely used by many unrelated
  apps.

## Decisions needed

1. **The name.** Before more people install the app.
2. **Share links or member accounts** for the choir and planner pages (4).
3. **AI.** Whether sermons may be sent to Anthropic, which model to use, and
   who holds and pays for the API key (8).
4. **YouTube in services.** Whether to support it given the licensing, and
   whether to show official channels only (7).
5. **Old .doc files.** Convert them on the server with LibreOffice, or ask for
   .docx (3).
6. **Choir copies of lyrics.** Confirm with the church's CCLI licence (5).

## Not verified

- The vendor's Cebuano word error figure for Whisper (40%), and the claims
  of SmartVerses, Pewbeam and CiteVerse.
- Which languages Chrome recognises on the device, and how fast Whisper or
  Moonshine run on a low-end laptop.
- Whether the desktop app's `app://` pages send a `Referer` YouTube accepts.
- Whether Claude handles Cebuano sermons well.
- The name searches, which can't rule out a trademark.

## Sources

- YouTube error 153 and the Referer:
  [Simon Willison](https://til.simonwillison.net/youtube/fixing-153-embed),
  [University of Michigan](https://teamdynamix.umich.edu/TDClient/30/Portal/KB/Article/14491/Fixing-YouTube-Player-Error-153-with-Referrer-Policy-Settings)
- Showing videos and lyrics in church:
  [CCLI's blog, via MediaShout](https://mediashout.com/?p=13870),
  [UCC copyright basics](https://www.ucc.org/copyright-compliance-basics-for-churches/),
  [Copyright Lately on embedding](https://copyrightlately.com/sdny-social-media-embedding/),
  [FIEC on streaming and copyright](https://fiec.org.uk/resources/sung-worship-and-copyright-in-online-services)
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
  [word-extractor](https://www.npmjs.com/package/word-extractor)
