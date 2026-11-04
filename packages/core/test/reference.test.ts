// Runs the importers on EasyWorship's own files. They are not in git: run
// tools/re/extract.sh first, or these tests are skipped.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import initSqlJs, { type Database } from "sql.js";
import { unzipSync, zipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import {
  readEwScheduleFile,
  formatRef,
  sectionsToText,
  textToSections,
  parsePassage,
  passageVerses,
  readEwb,
  readEwFiles,
  readEwPackage,
  readEwSongs,
  readEwThemes,
  songSlides,
} from "../src/index.ts";

const extract = fileURLToPath(new URL("../../../reference/extract/", import.meta.url));
let open: (path: string) => Database;

beforeAll(async () => {
  const SQL = await initSqlJs();
  open = (path) => new SQL.Database(readFileSync(extract + path));
});

describe.skipIf(!existsSync(extract))("EasyWorship reference data", () => {
  it("reads every demo song into labelled sections", () => {
    const songs = readEwSongs(open("demo/Data/Songs.db"), open("demo/Data/SongWords.db"));
    expect(songs).toHaveLength(223);
    const heart = songs.find((s) => s.title === "A Heart Like Thine")!;
    expect(heart.author).toBe("Judson Van DeVenter");
    expect(heart.sections.map((s) => s.label)).toEqual([
      "Chorus 1",
      "Verse 1",
      "Verse 2",
      "Verse 3",
      "Verse 4",
    ]);
    expect(heart.sections[1]!.lines[0]).toBe("Give me a love that knows no ill.");
    // every song has lyrics, and every slide has a label
    expect(songs.filter((s) => s.sections.length === 0)).toEqual([]);
    const unlabelled = songs.filter((s) => s.sections.some((x) => !x.label)).map((s) => s.title);
    expect(unlabelled).toEqual([]);
    // the editor's text round-trips every song exactly
    const changed = songs.filter(
      (s) =>
        JSON.stringify(textToSections(sectionsToText(s.sections))) !== JSON.stringify(s.sections),
    );
    expect(changed.map((s) => s.title)).toEqual([]);
    // the one chorus that spans two slides
    const glory = songs.find((s) => s.title === "A New Name In Glory")!;
    expect(glory.sections.slice(0, 2).map((s) => s.label)).toEqual(["Chorus 1", "Chorus 1"]);
  });

  it.each([
    ["KJV", 31102, "For God so loved the world, that he gave his only begotten Son"],
    ["HCSB", 31099, "For God loved the world in this way"],
    ["RVA", 31102, "Porque de tal manera amó Dios al mundo"],
  ])("decodes the %s Bible", (name, verseCount, john316) => {
    const bible = readEwb(open(`plugins/Bibles/${name}.ewb`));
    expect(bible.books).toHaveLength(66);
    let total = 0;
    for (const book of bible.books) {
      const verses = bible.bookVerses(book.number);
      expect(verses.every((v) => v.book === book.number && v.text.length > 0)).toBe(true);
      expect(Math.max(...verses.map((v) => v.chapter))).toBe(book.chapters.length);
      total += verses.length;
    }
    expect(total).toBe(verseCount);
    expect(bible.verse({ book: 43, chapter: 3, verse: 16 })!.text).toContain(john316);
  });

  it.each(["KJV", "RVA"])("finds the same chapter sizes as %s's book_info", (name) => {
    // book_info is clean in these two, so it cross-checks the verse index decoding
    const db = open(`plugins/Bibles/${name}.ewb`);
    const bible = readEwb(db);
    const declared = db
      .exec("select book_info from books order by rowid")[0]!
      .values.map((r) => Array.from((r[0] as Uint8Array).subarray(1)));
    expect(bible.books.map((b) => b.chapters)).toEqual(declared);
  });

  it.each([
    ["Jn 3:16", "John 3:16"],
    ["1 Jn 1:9", "1 John 1:9"],
    ["Phil 4:13", "Philippians 4:13"],
    ["Philem 1:6", "Philemon 1:6"],
    ["Jude 3", "Jude 1:3"],
    ["3 Jn 4", "3 John 1:4"],
    ["Song 2:1", "Song of Solomon 2:1"],
    ["Mt 5:3", "Matthew 5:3"],
    ["Mk 1:1", "Mark 1:1"],
    ["Ezek 37:1", "Ezekiel 37:1"],
    ["Jon 1:17", "Jonah 1:17"],
    ["Judg 6:12", "Judges 6:12"],
  ])("resolves %s to the right book", (input, expected) => {
    const kjv = readEwb(open("plugins/Bibles/KJV.ewb"));
    const passage = parsePassage(input, kjv.books)!;
    expect(passage).toBeDefined();
    expect(formatRef({ book: passage.book, ...passage.from }, kjv.books)).toBe(expected);
  });

  it("looks up a typed passage", () => {
    const kjv = readEwb(open("plugins/Bibles/KJV.ewb"));
    const passage = parsePassage("Ps 23", kjv.books)!;
    const verses = passageVerses(passage, kjv.bookVerses);
    expect(verses).toHaveLength(6);
    expect(verses[0]!.text).toBe("The LORD [is] my shepherd; I shall not want.");
  });

  it("reads the demo themes", () => {
    const themes = readEwThemes(open("demo/Data/PresentationLayouts.db"));
    expect(themes).toHaveLength(75);
    const cobalt = themes.find((t) => t.title === "Cobalt Abyss" && t.kind === "song")!;
    expect(cobalt.background).toEqual({
      kind: "gradient",
      angle: 120,
      stops: [
        { color: "#2327a0", at: 0 },
        { color: "#1b1b1b", at: 1 },
      ],
    });
    expect(cobalt.text?.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    const fall = themes.find((t) => t.title === "Fall Skies 1" && t.kind === "scripture")!;
    expect(fall.background).toMatchObject({
      kind: "video",
      file: "Videos/EWM-ewm_fs_bg#1.HD720.mp4",
    });
    // only the transparent themes have no background
    expect(themes.filter((t) => !t.background).map((t) => t.title)).toEqual([
      "Blank",
      "Lower Transparent",
      "Lower Transparent",
    ]);
  });
});

describe.skipIf(!existsSync(extract))("EasyWorship demo package", () => {
  it("imports songs, themes and media from the .ewpck", async () => {
    const SQL = await initSqlJs();
    const pkg = readEwPackage(readFileSync(extract + "plugins/Packages/demo.v5.ewpck"), SQL);
    expect(pkg.songs).toHaveLength(223);
    expect(pkg.themes).toHaveLength(75);
    expect(pkg.media.map((m) => m.path)).toContain("Videos/EWM-ewm_fs_bg#1.HD720.mp4");
    // every theme's media is in the package
    const paths = new Set(pkg.media.map((m) => m.path));
    const missing = pkg.themes.flatMap((t) =>
      t.background && "file" in t.background && !paths.has(t.background.file)
        ? [t.background.file]
        : [],
    );
    expect(missing).toEqual([]);
    // song themes have a visible copyright strip; the hidden scripture box is not picked up
    const song = pkg.themes.find((t) => t.kind === "song" && t.title === "Deep Ocean")!;
    expect(song.caption?.rect.y).toBeCloseTo(0.92);
    expect(songSlides(pkg.songs[0]!)[0]!.caption).toContain("Public Domain");
  });
});

describe.skipIf(!existsSync(extract))("ids", () => {
  it("are unique, since the app stores songs and themes by id", async () => {
    const SQL = await initSqlJs();
    const pkg = readEwPackage(readFileSync(extract + "plugins/Packages/demo.v5.ewpck"), SQL);
    expect(new Set(pkg.songs.map((s) => s.id)).size).toBe(pkg.songs.length);
    expect(new Set(pkg.themes.map((t) => t.id)).size).toBe(pkg.themes.length);
  });
});

// A snapshot of a real EasyWorship profile folder (reference/profile/Default,
// copied from /Users/Shared/Softouch/Easyworship/Default after a first run).
const profile = fileURLToPath(new URL("../../../reference/profile/Default/", import.meta.url));

describe.skipIf(!existsSync(profile))("EasyWorship profile folder", () => {
  it("imports from the profile layout (v6.1/Databases/Data, Resources)", async () => {
    const SQL = await initSqlJs();
    const files: Record<string, Uint8Array> = {};
    const walk = (dir: string, rel: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) walk(`${dir}${e.name}/`, `${rel}${e.name}/`);
        else if (/\.db$/.test(e.name) || rel.startsWith("Resources/"))
          files[`${rel}${e.name}`] = readFileSync(`${dir}${e.name}`);
      }
    };
    walk(profile, "");
    const imported = readEwFiles(files, SQL);
    expect(imported.songs).toHaveLength(223);
    expect(imported.themes.length).toBeGreaterThan(75);
    expect(new Set(imported.themes.map((t) => t.id)).size).toBe(imported.themes.length);
    const paths = new Set(imported.media.map((m) => m.path));
    const missing = imported.themes.flatMap((t) =>
      t.background && "file" in t.background && !paths.has(t.background.file)
        ? [`${t.title}: ${t.background.file}`]
        : [],
    );
    expect(missing).toEqual([]);
  });
});

describe.skipIf(!existsSync(extract))("EasyWorship presentations", () => {
  it("reads the demo's Introduction: text, a box background, per-slide transition and auto-advance", async () => {
    const SQL = await initSqlJs();
    const pkg = readEwPackage(readFileSync(extract + "plugins/Packages/demo.v5.ewpck"), SQL);
    expect(pkg.presentations.map((p) => p.title)).toEqual(["Introduction"]);
    const [intro] = pkg.presentations;
    expect(intro!.slides).toHaveLength(2);
    const [title, blank] = intro!.slides;
    // the title slide: "Speakers Name / Title" in a box with a gradient at 40%; the subtitle box is hidden
    expect(title!.texts.map((t) => t.lines)).toEqual([["Speakers Name", "Title"]]);
    expect(title!.texts[0]!.box.fill?.kind).toBe("gradient");
    expect(title!.texts[0]!.box.fillOpacity).toBe(0.4);
    expect(title!.transition).toEqual({ kind: "cover", direction: "up", durationMs: 750 });
    expect(title!.advanceMs).toBe(5000);
    // the blank slide: no text, its transition has no UID (Blend), no auto-advance
    expect(blank!.texts).toEqual([]);
    expect(blank!.transition?.kind).toBe("blend");
    expect(blank!.advanceMs).toBeUndefined();
  });
});

describe.skipIf(!existsSync(extract))("EasyWorship schedule files", () => {
  // No schedule saved by EasyWorship is at hand yet. This builds one as the
  // binary and OpenLP's importer describe them: main.db with the presentation
  // schema (here the demo's own, plus a song and a picture) and media/.
  async function build() {
    const SQL = await initSqlJs();
    const pkg = unzipSync(readFileSync(extract + "plugins/Packages/demo.v5.ewpck"));
    const db = new SQL.Database(pkg["Data/PresentationLayouts.db"]!);
    db.exec(`
      update presentation set group_level = 5;
      insert into presentation (rowid, presentation_uid, presentation_type, title, author, copyright, reference_number, group_level, order_index)
        values (9001, 'hymn-uid', 6, 'Test Hymn', 'A. Writer', 'Public Domain', '12345', 0, 0),
               (9002, 'sky-uid', 2, 'Sky picture', '', '', '', 0, 1);
      insert into slide (rowid, presentation_id, order_index) values (9001, 9001, 0), (9003, 9001, 1), (9002, 9002, 0);
      insert into resource (rowid, resource_type) values (90001, 6), (90003, 6), (90002, 2);
      insert into resource_text (resource_id, rtf) values
        (90001, '{\\rtf1\\ansi Verse 1\\par Holy, holy, holy\\par}'),
        (90003, '{\\rtf1\\ansi Chorus\\par Early in the morning\\par}');
      insert into element (rowid, slide_id, element_type, element_style_type, order_index, foreground_resource_id) values
        (90001, 9001, 6, 4, 1, 90001), (90003, 9003, 6, 4, 1, 90003), (90002, 9002, 2, 0, 1, 90002);
      insert into file (rowid, file_hash, filename) values (77, 'h', 'a1b2c3.jpg');
      insert into resource_image (resource_id, file_id, original_filename) values (90002, 77, '<images>Sky.jpg');
    `);
    const picture = pkg["Resources/Images/Vivid Gradient Still.jpg"]!;
    const zip = zipSync({ "main.db": db.export(), "media/a1b2c3.jpg": picture }, { level: 0 });
    // EasyWorship writes a bad CRC for main.db (OpenLP skips the check): break it here too
    const view = new DataView(zip.buffer);
    view.setUint32(14, 0xdeadbeef, true); // the first local header's CRC
    for (let i = 30; i < zip.length - 4; i++)
      if (view.getUint32(i, true) === 0x02014b50) {
        view.setUint32(i + 16, 0xdeadbeef, true);
        break;
      } // and main.db's central directory entry (the first)
    return { SQL, zip, picture };
  }

  it("reads songs as songs, pictures through the file table, the rest as slides, in schedule order", async () => {
    const { SQL, zip, picture } = await build();
    const schedule = readEwScheduleFile(zip, SQL);
    expect(schedule.items.map((i) => [i.type, i.title])).toEqual([
      ["song", "Test Hymn"],
      ["media", "Sky picture"],
      ["presentation", "Introduction"],
    ]);
    expect(schedule.songs).toEqual([
      {
        id: "hymn-uid",
        title: "Test Hymn",
        author: "A. Writer",
        copyright: "Public Domain",
        administrator: "",
        ccli: "12345",
        tags: "",
        sections: [
          { label: "Verse 1", lines: ["Holy, holy, holy"] },
          { label: "Chorus", lines: ["Early in the morning"] },
        ],
      },
    ]);
    expect(schedule.items[1]).toMatchObject({ type: "media", path: "Images/Sky.jpg" });
    expect(schedule.media).toEqual([{ path: "Images/Sky.jpg", bytes: picture }]);
    expect(schedule.presentations.map((p) => p.title)).toEqual(["Introduction"]);
  });

  it("says what is wrong with other files", async () => {
    const SQL = await initSqlJs();
    expect(() => readEwScheduleFile(new TextEncoder().encode("hello"), SQL)).toThrow(
      "not a ZIP file",
    );
    expect(() => readEwScheduleFile(zipSync({ "a.txt": new Uint8Array([1]) }), SQL)).toThrow(
      "no main.db",
    );
  });
});
