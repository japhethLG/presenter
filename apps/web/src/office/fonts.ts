// The app's two fonts (styles/fonts.css: Inter, Source Serif 4), for LibreOffice too.
// Its WebAssembly build carries only its own (Liberation, Carlito, DejaVu…),
// so a template's slides came out in look-alikes. These are the same files
// the app shows, as fontsource ships them (WOFF), made TrueType again
// (woffToSfnt), and written where LibreOffice looks for fonts before it
// starts (office/main.ts). Both are under the SIL Open Font License.
import { unzlibSync } from "fflate";
import interBold from "@fontsource/inter/files/inter-latin-700-normal.woff?url";
import interBoldItalic from "@fontsource/inter/files/inter-latin-700-italic.woff?url";
import interItalic from "@fontsource/inter/files/inter-latin-400-italic.woff?url";
import interRegular from "@fontsource/inter/files/inter-latin-400-normal.woff?url";
import serifBold from "@fontsource/source-serif-4/files/source-serif-4-latin-700-normal.woff?url";
import serifBoldItalic from "@fontsource/source-serif-4/files/source-serif-4-latin-700-italic.woff?url";
import serifItalic from "@fontsource/source-serif-4/files/source-serif-4-latin-400-italic.woff?url";
import serifRegular from "@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff?url";

/** Where LibreOffice finds the fonts it carries. */
export const FONT_DIR = "/instdir/share/fonts/truetype";

const FONTS: Record<string, string> = {
  "Inter-Regular.ttf": interRegular,
  "Inter-Italic.ttf": interItalic,
  "Inter-Bold.ttf": interBold,
  "Inter-BoldItalic.ttf": interBoldItalic,
  "SourceSerif4-Regular.ttf": serifRegular,
  "SourceSerif4-Italic.ttf": serifItalic,
  "SourceSerif4-Bold.ttf": serifBold,
  "SourceSerif4-BoldItalic.ttf": serifBoldItalic,
};

/** The fonts as TrueType files, by their names. */
export async function appFonts(): Promise<{ name: string; bytes: Uint8Array }[]> {
  return Promise.all(
    Object.entries(FONTS).map(async ([name, url]) => ({
      name,
      bytes: woffToSfnt(new Uint8Array(await (await fetch(url)).arrayBuffer())),
    })),
  );
}

/**
 * A WOFF font as the TrueType or OpenType file it wraps (W3C WOFF 1.0): the
 * same tables, each inflated where it was compressed, behind an ordinary
 * table directory.
 */
export function woffToSfnt(woff: Uint8Array): Uint8Array {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (v.getUint32(0) !== 0x774f4646) throw new Error("not a WOFF font");
  const count = v.getUint16(12);
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 44 + i * 20;
    const [offset, compLength, origLength] = [
      v.getUint32(at + 4),
      v.getUint32(at + 8),
      v.getUint32(at + 12),
    ];
    const raw = woff.subarray(offset, offset + compLength);
    return {
      tag: v.getUint32(at),
      checksum: v.getUint32(at + 16),
      data: compLength < origLength ? unzlibSync(raw) : raw,
    };
  });
  const head = 12 + count * 16;
  const size = tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), head);
  const out = new Uint8Array(size);
  const o = new DataView(out.buffer);
  const power = 2 ** Math.floor(Math.log2(count));
  o.setUint32(0, v.getUint32(4));
  o.setUint16(4, count);
  o.setUint16(6, power * 16);
  o.setUint16(8, Math.log2(power));
  o.setUint16(10, count * 16 - power * 16);
  let at = head;
  tables.forEach((t, i) => {
    const r = 12 + i * 16;
    o.setUint32(r, t.tag);
    o.setUint32(r + 4, t.checksum);
    o.setUint32(r + 8, at);
    o.setUint32(r + 12, t.data.length);
    out.set(t.data, at);
    at += (t.data.length + 3) & ~3;
  });
  return out;
}
