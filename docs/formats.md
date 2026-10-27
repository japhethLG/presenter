# EasyWorship 8 data formats

What EasyWorship 8.0.49 (macOS) stores and how, as found on 27 October 2026.
Each claim says how it was established:

- **observed**: read directly from the bundled files (the demo package, the
  three Bibles) with `sqlite3 -readonly`, or from strings and RTTI in the
  binary.
- **checked**: a decoder was written and run over all the data.
- **inferred**: consistent with the evidence, but not proven. Verify before
  relying on it.

`tools/re/extract.sh` rebuilds `reference/extract/` from the DMG; the paths
below are relative to it.

## The application

- **observed** Embarcadero Delphi 12 (compiler 36.0) with FireMonkey (FMX), a
  universal x86_64 + arm64 Mach-O (`EasyWorship`, 251 MB). It ships
  `sqlite3.dylib`, FFmpeg 6 (with SoundTouch), NDI, OpenSSL and ICU 72.
- **observed** `EasyWorshipHelper.app` (in `Resources/EasyWorshipHelper.zip`)
  is a second Delphi app with the same libraries; its role is not known
  (`EW.HelperConnection` in the main app talks to it).
- **observed** `EasyWorship.gol` starts with the magic `GOLN` and is 1.3 MB of
  high-entropy data. Its purpose is unknown. It is not needed for the core
  features.
- **observed** Forms are not stored as plain `TPF0` streams in the binary;
  only 25 style resources are. The UI structure below comes from unit and
  handler names instead.

## Profile databases

A profile is a folder of SQLite databases. The binary names (**observed**):
`Songs.db`, `SongWords.db`, `SongKeys.db`, `SongHistory.db`, `Media.db`,
`MediaKeys.db`, `Presentations.db`, `PresentationLayouts.db`,
`PresentationKeys.db`, `Themes.db`, `ThemeKeys.db`, `Backgrounds.db`,
`Collections.db`, `Alerts.db`, `ServiceIntervals.db`, `LiveSettings.db`,
`LiveMessageSettings.db`, `LiveNurserySettings.db`, `FoldbackSettings.db`,
`Settings.db`, `Packages.db`, `Computers.db`, `Users.db`, and `main.db` (used
for schedules and packs, **inferred**).

The demo package holds six of them (`demo/Data/`). Their full schema is in
`sqlite3 -readonly <db> .schema`; the parts that matter are below.

Common conventions (**observed**):

- Text columns use a custom collation `UTF8_U_CI` (case-insensitive Unicode).
  Plain `sqlite3` refuses to compare those columns; use `col || ''` to drop
  the collation, or register a collation of that name.
- Columns have pseudo-types the app interprets: `rtf`, `jpeg`, `png`,
  `int64a` (an array), `boolean`, `datetime`.
- UIDs look like `1-0B288661-4078-4334-AE9B-F726BEBA18C2` (a version prefix
  and a GUID). Songs from the bundled library use `PCI-<sha1>`.
- Each database has a `revision` table (`tablename`, `key`, `revision_num`)
  that counts edits, used to notice changes.
- Colours are Delphi `TColor` integers, `0x00BBGGRR`. **checked**: the theme
  "Cobalt Abyss" has `0xA02723`, which is blue only when read as BGR, and
  "Garnet Ash" has `0x020087` (dark red).

### Songs: `Songs.db` + `SongWords.db`

- `song`: `title`, `author`, `copyright`, `administrator`, `description`,
  `tags`, `reference_number` (CCLI number), `song_uid`, `song_rev_uid`,
  `presentation_id` (a custom layout, 0 for none), `vendor_id`.
- `word`: one row per song (`song_id` is unique).
  - `words` is RTF (`\rtf1\ansi`).
  - `slide_uids` is a comma-separated list, one UID per slide.
  - `slide_layout_revisions` and `slide_revisions` are revision arrays.
- Lyrics layout (**checked** on all 223 demo songs by
  `packages/core/src/ew/songs.ts`):
  - A section starts with a label paragraph (`Verse 1`, `Chorus 1`).
  - Its lines follow, one `\par` each.
  - An empty paragraph (`\par` alone) ends a slide.
  - A slide with no label line continues the section before it. One demo
    chorus spans two slides this way.
  - The demo songs only use `Verse n` and `Chorus n`.
  - Formatting is limited to `\plain\f1` and font table entries.
- `SongHistory.db` and the `EW.SongActivity` unit record when songs were
  shown, for CCLI reporting (**observed** names only).

### Bibles: `.ewb`

A SQLite database (**checked** on KJV, HCSB and RVA: every verse decodes, and
each book's index ends exactly at the end of its text).

| table     | contents                                                                          |
| --------- | --------------------------------------------------------------------------------- |
| `header`  | `name`, `abbrev_name`, `lang_code`, `plugin_version`, `format_version`, `copyright`, `license` |
| `books`   | one row per book, `rowid` = book number 1–66                                       |
| `streams` | one zlib stream per book, `rowid` = book number                                    |
| `words`   | a search index: `word` and `verse_info` (packed verse references)                  |

- `books.book_info` is the chapter count followed by one verse count per
  chapter, one byte each (Genesis: `32 1F 19 18 …` = 50 chapters of 31, 25,
  24, … verses).
  - It is unreliable: the HCSB's 2 Samuel has two stray bytes in it.
  - The port takes chapter sizes from `verse_info` instead.
  - Some verses are simply missing from the bundled HCSB file:
    - Ps 81:1, which goes straight from 80:19 to 81:2, although the HCSB
      translates that verse;
    - Acts 15:34.

    So not every chapter runs 1…n.
- Importing from a live EasyWorship profile: close EasyWorship first, or also
  read each database's `-wal` file. sql.js loads only the main `.db` file.
- `books.verse_info` holds one 8-byte record per verse, two little-endian
  `u32`s:
  - `packed = offset << 10 | length`
  - `ref = 0x22000000 + book << 18 + chapter << 10 + verse << 2`
    (book 7 bits, chapter 8 bits, verse 8 bits)
- The stream inflates to UTF-8 text. Offsets and lengths count **UTF-16 code
  units** (Delphi strings), not bytes. Each verse is at
  `text[2 + offset, 2 + offset + length)`, with a trailing space.
- The first two characters are a prefix of unknown meaning (`\0\x11` in KJV,
  `\0$` in RVA).
- In the KJV, words in `[brackets]` are the translators' italics.
- `words.verse_info` uses the same `ref` encoding as `books.verse_info`.

`tools/re/ewb_dump.py` is the reference decoder.

### Slides, themes and layouts: `PresentationLayouts.db`

Every visual thing is a **presentation** made of **slides** made of
**elements**. Themes and song layouts are presentations too.

- `presentation`: `presentation_type`, `title`, `aspect_ratio` (e.g. `Auto`),
  `looping`, `auto_theme`, `notes`, `thumbnail` (JPEG).
- `presentation_type` values (**observed** in the RTTI, in declaration order;
  they agree with the demo data):

  | value | type         | value | type                  |
  | ----: | ------------ | ----: | --------------------- |
  |     0 | None         |     9 | Web                   |
  |     1 | Video        |    10 | PowerPoint            |
  |     2 | Image        |    11 | Theme                 |
  |     3 | Feed         |    12 | Presentation theme    |
  |     4 | DVD          |    13 | Song theme            |
  |     5 | Audio        |    14 | Scripture theme       |
  |     6 | Song         |    15 | FoldBack (stage)      |
  |     7 | Scripture    |    16 | Nursery               |
  |     8 | Presentation |    17 | Message               |

- `slide`: belongs to a presentation and has an `order_index`.
  - `layout_flag` and `theme_slide_uid` pick a layout from the theme
    (`TITLE`, `BLANK`, …).
  - `theme_id` points at the theme presentation.
- `element`: belongs to a slide.
  - `element_type` and `order_index` (z-order).
  - `x`, `y`, `width`, `height` are **fractions of the slide** (0–1), so a
    layout is independent of resolution.
  - `background_resource_id`, `foreground_resource_id` and
    `shape_resource_id` point at resources.
  - `from_master` marks an element that comes from the theme.
- `element_type` values (**observed** RTTI):

  | value | type        | value | type              |
  | ----: | ----------- | ----: | ----------------- |
  |     0 | None        |     8 | Web               |
  |     1 | Video       |     9 | Comment           |
  |     2 | Image       |    10 | PlaceHolder       |
  |     3 | Feed        |    11 | FoldBackTarget    |
  |     4 | DVD         |    12 | PowerPoint        |
  |     5 | Audio       |    13 | BuildVideoControl |
  |     6 | Text        |    14 | BuildVideo        |
  |     7 | Shape       |                           |

  In the demo data:
  - Every slide has a type 0 element covering `(0,0,1,1)`; its foreground
    is the slide background.
  - Every slide has a type 5 element in the top-left corner; it is a slide's
    audio slot (**inferred**).
- `element_style_type` is the text role (**observed** RTTI `est*`;
  `tools/re/rtti_enum.py` prints any of these enums):
  - 0: None
  - 1: Default
  - 2: Text
  - 3: Presentation (body)
  - 4: Song
  - 5: Scripture
  - 6: Title
  - 7: SubTitle
  - 8: Copyright
  - 9: Media
  - 10–12: FoldBack, FoldBackNextItem, FoldBackClock
  - 13: NurseryAlert
  - 14: MessageAlert
  - 15: FoldBackSI

  This agrees with the demo themes:
  - Song themes have a Song box, a Copyright strip (`y = 0.92`) and a
    Scripture box that is `Hidden`.
  - Scripture themes have only a Scripture box.
- A theme's slides are tagged with `theme_slide_uid`. The first slide is
  `SONG`, `SCRIPTURE` or `PRESENTATION`; presentation themes add `MASTER`
  layouts. The background element is the first one:
  - type 0, with a colour or gradient foreground; or
  - type 1, a video, with a colour background behind it.
- `resource` plus one table per kind, keyed by `resource_type`
  (**observed** RTTI, matches the per-table row counts):

  | value | type         | table                            | value | type           | table               |
  | ----: | ------------ | -------------------------------- | ----: | -------------- | ------------------- |
  |     1 | Video        | `resource_video`                 |     9 | Gradient       | `resource_gradient` + `_color` |
  |     2 | Image        | `resource_image`                 |    10 | PowerPoint     | `resource_powerpoint` |
  |     3 | Feed         | `resource_feed`                  |    11 | FoldBackTarget |                     |
  |     4 | DVD          | `resource_dvd`                   |    12 | Web            | `resource_web`      |
  |     5 | Audio        | `resource_audio`                 |    13 | Shape          | `resource_shape`    |
  |     6 | Text         | `resource_text` (RTF)            |    14 | BuildVideoControl | `resource_buildvideocontrol` |
  |     7 | CommentBK    |                                  |    15 | BuildVideo     |                     |
  |     8 | Color        | `resource_color` (`TColor`)      |       |                |                     |

  More detail on some of them:
  - **Gradient**: `resource_gradient` holds `angle` in degrees.
    `resource_gradient_color` holds the stops: `color_from`, `color_to`,
    `percent_from`, `percent_to` and `ramp`.
  - **Image**: `original_filename` like `<images>Name.jpg`, where `<images>`
    stands for the profile's media folder.
  - **Video**: `duration` is in 100 ns units (`600000000` = 60 s).
  - **Shape**: `shape_data` is XML in a DrawingML-like dialect
    (`http://www.stdok.com/2014/presentation/shapes`). The preset catalogue
    is `plugins/Shapes/SD.PresetShapes.1.xml`.
  - **Text**: RTF with private control words: `\sdewparatemplatestyle300`,
    `\sdfsreal` (real font size), `\sdfsdef`, `\sdfsauto` (auto-fit),
    `\sdasbaseline`.
- Properties: `element_property_group` (`link_id` → element, `group_name`)
  and `element_property` (`key`, `value`, `value_type`). The same pair exists
  for slides and presentations.
  - `value_type` (**inferred** from the values):
    - 0: integer
    - 2: float
    - 3: string
    - 5: boolean
    - 6: an enumeration or percentage
  - Groups seen on elements:
    - `Background`, `Foreground`, `Border` (Color, Opacity, Position)
    - `Shadow` (Enabled, Offset, Radius)
    - `Reflection` (Size, Opacity)
    - `Text_Margins` (Left, Right, Top, Bottom, as fractions)
    - `Element` (Hidden)
    - `Overrides`: `mofText`, `mofDims`, `mofBackground`, `mofForeground`
      mark what a slide overrides from its theme.
    - `Text_Style_<n>`: one per text role.
  - `@changed` / `@mofChanged` mark properties set explicitly.
- Slide properties carry **transitions** and **auto-advance**:
  - `TransitionIn`: `UID` (`sdDXCover`, …), `Duration` (ms), `Ramp` (easing),
    `Value-<Input>` (the transition's inputs, e.g. `Value-Direction`),
    `LockBackground`, `AlwaysReset`.
  - `SlideAdvance`: `Action`, and `Delay` (ms).
- **Presentations** (`presentation_type` 8; **checked** on the demo's
  "Introduction"):
  - A slide's background is its first element's foreground or background.
    When it has none, it is its theme's: `slide.theme_id` names the theme
    presentation, and its first slide's background applies.
  - Text elements carry their text as RTF in `resource_text`.
  - An element's `background_resource_id` fills its own box, with
    `Background.Opacity` in percent (40 in the demo).
  - `TransitionIn` and `SlideAdvance` (`Action` 1, `Delay` in ms) are slide
    properties.
- `token`: live text tokens (clocks, countdowns) with format, interval and
  overrun (`EW.TokenData`, `EW.Clock`).

### Media: `Media.db`

`media`: `media_type` (the presentation type values above), `title`,
`path`/`filename`, `file_hash`, `width`, `height`, `duration`, `start_pos`,
`end_pos`, `poster_frame_pos`, `mute`, `volume`, `repeating`, `aspect_type`,
`alpha_channel_mode`, `thumbnail_url`. Live inputs (`feed_pc`, capture
devices) and DVDs have their own tables.

### Themes and presentations: `Themes.db`, `Presentations.db`

Library indexes. `file_item.presentation_id` points into
`PresentationLayouts.db`, and `presentation_type` (12/13/14) says which
library a theme belongs to. Themes in the demo are not file based
(`file_based = 0`).

### Where a profile lives (macOS)

**Observed** with `lsof` on the running app after its first run, 27 October.

`/Users/Shared/Softouch/` holds two trees:

- **`Easyworship/<Profile>/`, the profile:**
  - `Resources/{Images,Videos,Audio,Presentations,Themes,Schedules,SharedMedia}/`
  - `v6.1/Databases/Data/*.db`: the databases above, plus `Users.db`,
    `Computers.db` and `Packages.db`.
  - `v6.1/Datacache/Thumbnails/media.thumb.2.db` and
    `v6.1/Options/<Profile>.ewo/Thumbnails/slide.thumb.6.db`: caches of
    EasyWorship's own renders.
    - Slides are keyed by `item_type`, `item_id`, `slide_uid` and
      `thumbnail_size`.
    - Both caches start empty and fill as slides are viewed.
  - `v6.1/Options/<Profile>.ewo/Data/`: per-output settings
    (`Live.Settings.db`, `Foldback.Settings.db`, `Alt.Settings.db`, the
    message and nursery variants), plus `Alerts.db` and `ServiceIntervals.db`.
  - `version.dat` holds `8.0.7.0` and `6.5.1.0`; `locale.dat` holds the ICU
    locale.
- **`Easyworship.v8/`, application-wide:**
  - `Plugins/` (Bibles, transitions, shapes, web);
  - `Settings/` (`HotKeys.2.ini`, `RemoteControlSettings.ini`,
    `MIDIControls.7.db`);
  - `Profiles/<Profile>.ewp`, the profile list (UTF-8 text);
  - `License/` and `Helper/`.

A profile has the same `Data/` + `Resources/` layout as a package, one level
deeper. The port imports either through `readEwFiles`.

`presentation.thumbnail` is empty for every theme in a fresh profile, so
EasyWorship does not store renders of its themes.

### Packages: `.ewpck`

A ZIP archive (stored, not compressed) (**observed**):

- `Data/*.db`: the databases.
- `Resources/{Images,Videos,Audio,Presentations,Themes,Schedules,SharedMedia}`:
  the files they reference.

### Schedules

**Observed** in the binary's strings, next to `main.db`, the code that
writes and reads EasyWorship's own files:

- `PRAGMA synchronous=OFF`;
- `INSERT INTO info (rowid, version, version_min) VALUES (1, …)` with
  `8.0.7.0` and `6.5.1.0`;
- a `media/` folder;
- `SELECT presentation_uid, presentation_rev_uid, presentation_type, title,
  author, aspect_ratio FROM presentation`;
- queries joining `resource_*` to `file` (`file_hash`, `filename`,
  `shared_filename`).

So these files are a ZIP holding `main.db` (the presentation schema, as in
`PresentationLayouts.db`) and `media/`.

**Inferred:**

- A schedule (`.ewsx`) is such a file. Each item is a presentation, ordered
  by `group_level` and `order_index` (the index
  `idx_presentations_group_level_order_index` exists for this).
- Items are typed by `presentation_type`.
- The binary also has `EW.ScheduleFile2009` (the older `.ews`) and
  `EW.FileBuilder6`.

**A second source agrees:** OpenLP's EasyWorship importer
(`openlp/plugins/songs/lib/importers/easyworship.py`, `import_ewsx`). It:

- opens `main.db` at the root of the ZIP;
- takes `presentation_type = 6` as songs;
- reads each slide's song text from the RTF of the `element_type 6`,
  `element_style_type 4` element (`resource_text.rtf`), in `slide.order_index`
  order;
- skips the ZIP's CRC check, with the comment "eswx has bad CRC for the
  database for some reason (custom CRC?)".

**Not yet observed:** no schedule saved by EasyWorship has been seen here.

The port's reader is `packages/core/src/ew/scheduleFile.ts`:

- Songs come in as songs, the way OpenLP reads them, and join the library.
- Scripture and presentations come in as the slides EasyWorship stored.
- Pictures and videos come in as media items. Their packed copies are found
  through the `file` table (`filename`, `shared_filename`) under `media/`.

Its tests use a file built from the demo's database plus a song and a
picture, with a deliberately bad CRC on `main.db`.

To confirm it on a real file, save a schedule in EasyWorship with a song, a
passage and a picture, and open it.

## How EasyWorship draws a song slide

**Observed** in EasyWorship's own renders of the five slides of "A Heart
Like Thine", 27 October:

- They come from its thumbnail cache (`slide.thumb.6.db`, filled as slides
  are shown). Each is a 384×384 RGBA PNG holding only the text, with no
  background.
- `tools/re/ew_thumbs.py` copies them out, matched to slides through
  `SongWords.slide_uids`. Thumbnail `rowid` order is not slide order.
- `tools/e2e/render.mjs` measures them against the port's renders.

What they show, and what the port now does to match:

- **Font.** Bold Tahoma.
  - Ranked against Verdana, Arial, Helvetica, Geneva and Lucida Grande by
    where lines wrap and how wide they are, Tahoma matches line widths
    within 0.01 of the slide. Verdana wraps more lines on every slide.
  - Lines too long for the box are split into balanced halves ("Come to my
    soul, / blessed Jesus."), which is CSS `text-wrap: balance`.
- **Size.** Text starts at the default size `\sdfsdef 131.22` and only
  shrinks to fit; it never grows to fill the box.
  - Sizes are pixels of a 1920-wide slide: 131.22 → 26 px at 384.
  - All five slides render at the same size.
- **Margins.** The side margins, for a theme that sets none, lie between
  0.0071 and 0.0096 of the slide. "Only a joy, a few brief years," fits on
  one line, while "Fill me with love as I recline.", 0.5% wider, wraps. The
  port uses 0.008.
- **The text box avoids the credit.** The lyrics centre at 0.46 of the
  height: the middle of the Song box above the Copyright strip (0–0.92),
  not of the whole slide.
- **Outline and shadow.** The text has a black outline and a drop shadow,
  though the themes set neither. They are on unless a theme sets
  `Shadow.Enabled` / `Stroke.Enabled` to 0.
- **The credit** is on every slide, bottom-left and left-aligned, in two
  lines: "Title - Author", then the copyright. It is about 48 px (of 1920)
  with loose line spacing.

Still open:

- **Why the renders are square.** The profile's aspect is `Auto`, and only
  one display was attached. The port keeps 16:9 and renders square only for
  the comparison.
- **Where the CCLI number goes.** No demo song has one.
- **Per-song versus per-slide fitting**, and the shadow's exact offset.
- **Scripture and other themes.** Renders of a scripture passage, or of a
  song under a theme with its own text styles, would widen the reference set.

## Transitions

`plugins/Transitions/{hlsl,metal}` holds one shader per transition. Each file
has a `SHADERDATA` JSON header with its UID and inputs
(`tools/re/shaderdata.py` prints them):

| UID          | title     | inputs                                                                                 |
| ------------ | --------- | -------------------------------------------------------------------------------------- |
| `sdDXBlend`  | Blend     | none                                                                                   |
| `sdDXCover`  | Cover     | Direction (left, right, down, up, and the four diagonals), FadeIn, FadeOut              |
| `sdCube`     | Cube      | Direction (4), pushDistance, backgroundBrightness 10, reflectionSize 30, reflectionOpacity 20 |
| `sdDXDrop`   | Drop      | FadeIn, FadeOut                                                                        |
| `sdHexTile`  | Hex Tile  | none                                                                                   |
| `sdDXIris`   | Iris      | Direction (out, in), BorderSoftness 10                                                 |
| `sdPageFlip` | Page Flip | Direction (left, right), FadeIn, FadeOut, pageTransparency 50                          |
| `sdDXPush`   | Push      | Direction (4), FadeIn, FadeOut                                                         |
| `sdDXReveal` | Reveal    | Direction (8), FadeIn, FadeOut                                                         |
| `sdDXWipe`   | Wipe      | Direction (8), BorderSoftness 5                                                        |

The engine's shader inputs are `sdProgressF`, `sdSrcTexture` and
`sdDstTexture`.

Cube comes from gl-transitions (MIT, by gre) and Hex Tile from Shadertoy
(CC0); the port can take those two from their upstream sources. The others
are EasyWorship's own and must be written fresh from the parameter table.

## Still unknown

- The schedule file format: the reader matches OpenLP's, but is untried on a real file (see above).
- `EasyWorship.gol` (`GOLN`).
- `element_style_type` and the `Text_Style_<n>` numbers (100–103, 201–203,
  300–309, 400–401).
- The `Ramp` easing values.
- The meaning of `SlideAdvance.Action`.
- The 2-character prefix of Bible streams.
- The remote-control protocol (`EW.RemoteServer`, Bonjour discovery).
- `SongKeys.db` / `word_key` search indexes. The port can build its own
  index instead.
