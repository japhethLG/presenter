import { describe, expect, it } from "vitest";
import { openBible, parsePassage, passageVerses, readZefania } from "../src/index.ts";
import { ZEFANIA as XML } from "./zefaniaSample.ts";

describe("readZefania", () => {
  const data = readZefania(XML);
  const bible = openBible(JSON.parse(JSON.stringify(data)));

  it("reads the books, chapters and verses, with the language's book names", () => {
    expect(data).toMatchObject({
      format: "presenter-bible-1",
      name: "Cebuano Ang Biblia (Bugna Version)",
      abbrev: "CEB-B",
      language: "ceb",
    });
    expect(bible.books.map((b) => b.name)).toEqual(["Mga Salmo", "Juan", "Bugna"]);
    // a chapter's verse count; chapters before the first one given are empty
    expect(bible.books[1]!.chapters).toEqual([1, 0, 17]);
  });

  it("keeps styled words in place, drops ¶, and tidies spaces", () => {
    expect(bible.verse({ book: 19, chapter: 23, verse: 1 })?.text).toBe(
      "Si Jehova mao ang akong magbalantay; dili ako magakulang.",
    );
    expect(bible.verse({ book: 19, chapter: 23, verse: 2 })?.text).toBe(
      "Sa mga lunhaw nga sibsibanan.",
    );
  });

  it("finds passages by Cebuano names (with or without Mga) and by English ones", () => {
    const at = (ref: string) => {
      const p = parsePassage(ref, bible.books);
      return (
        p && passageVerses(p, bible.bookVerses).map((v) => `${v.book} ${v.chapter}:${v.verse}`)
      );
    };
    expect(at("Juan 3:16-17")).toEqual(["43 3:16", "43 3:17"]);
    expect(at("John 3:16")).toEqual(["43 3:16"]);
    expect(at("Salmo 23:1")).toEqual(["19 23:1"]);
    expect(at("Mga Salmo 23:2")).toEqual(["19 23:2"]);
    expect(at("Psalm 23:1")).toEqual(["19 23:1"]);
    expect(at("Rev 1:1")).toEqual(["66 1:1"]);
    expect(at("Bugna 1:1")).toEqual(["66 1:1"]);
    expect(at("Nowhere 1:1")).toBeUndefined();
  });

  it("refuses what isn't one", () => {
    expect(() => readZefania("<html></html>")).toThrow("not a Zefania XML Bible");
  });
});
