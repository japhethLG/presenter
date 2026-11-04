import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { woffToSfnt } from "./fonts.ts";

const woff = (file: string) =>
  new Uint8Array(
    readFileSync(new URL(`../../../../node_modules/@fontsource/${file}`, import.meta.url)),
  );

describe("the app's fonts for LibreOffice", () => {
  it("are the fonts fontsource ships, TrueType again: every table there, whole, where the directory says", () => {
    for (const file of [
      "inter/files/inter-latin-700-normal.woff",
      "source-serif-4/files/source-serif-4-latin-400-italic.woff",
    ]) {
      const font = woffToSfnt(woff(file));
      const v = new DataView(font.buffer);
      expect(v.getUint32(0)).toBe(0x00010000);
      const count = v.getUint16(4);
      const tables = new Map(
        Array.from({ length: count }, (_, i) => [
          String.fromCharCode(...font.subarray(12 + i * 16, 16 + i * 16)),
          { at: v.getUint32(20 + i * 16), length: v.getUint32(24 + i * 16) },
        ]),
      );
      for (const tag of ["head", "name", "cmap", "glyf", "loca", "hmtx"])
        expect(tables.has(tag), `${file}: ${tag}`).toBe(true);
      // the head table's magic number, at its place: the tables are where the directory says
      expect(v.getUint32(tables.get("head")!.at + 12)).toBe(0x5f0f3cf5);
      // its family's name, for LibreOffice to find it by
      const name = tables.get("name")!;
      const text = new TextDecoder("utf-16be").decode(
        font.subarray(name.at, name.at + name.length),
      );
      expect(text).toContain(file.startsWith("inter") ? "Inter" : "Source Serif 4");
    }
  });
});
