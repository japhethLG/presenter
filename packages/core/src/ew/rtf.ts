// Just enough RTF to read EasyWorship lyrics and text resources: paragraphs of
// plain text. Formatting is dropped; destinations ({\fonttbl}, {\*\…}) are skipped.

const SKIPPED_DESTINATIONS = new Set([
  "fonttbl",
  "colortbl",
  "stylesheet",
  "info",
  "pict",
  "listtable",
  "listoverridetable",
  "pntext",
  "pntxtb",
  "pntxta",
]);

// \'hh escapes are in the document's ANSI code page. EasyWorship writes \ansi
// (Windows-1252): Latin-1, except 0x80–0x9F, which hold curly quotes, dashes and the ellipsis.
const CP1252_80_9F = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f" + "\u0090‘’“”•–—˜™š›œ\u009džŸ";

const ansiChar = (code: number) =>
  code >= 0x80 && code <= 0x9f ? CP1252_80_9F[code - 0x80]! : String.fromCharCode(code);

export function rtfParagraphs(rtf: string): string[] {
  const paragraphs: string[] = [];
  let current = "";
  // One entry per open group: whether its text is skipped.
  const skipping: boolean[] = [false];
  // Characters to drop after a \uN escape (its ANSI fallback), set by \ucN.
  let ucSkip = 1;
  let pendingSkip = 0;
  let i = 0;

  const skipped = () => skipping[skipping.length - 1] === true;
  const emit = (text: string) => {
    if (skipped()) return;
    if (pendingSkip > 0) {
      pendingSkip--;
      return;
    }
    current += text;
  };

  while (i < rtf.length) {
    const c = rtf[i]!;
    if (c === "{") {
      skipping.push(skipped());
      i++;
    } else if (c === "}") {
      if (skipping.length > 1) skipping.pop();
      i++;
    } else if (c === "\\") {
      const next = rtf[i + 1] ?? "";
      if (next === "\\" || next === "{" || next === "}") {
        emit(next);
        i += 2;
      } else if (next === "'") {
        emit(ansiChar(parseInt(rtf.slice(i + 2, i + 4), 16)));
        i += 4;
      } else if (next === "*") {
        skipping[skipping.length - 1] = true;
        i += 2;
      } else if (next === "\n" || next === "\r") {
        // "\" + newline is a paragraph mark
        if (!skipped()) {
          paragraphs.push(current);
          current = "";
        }
        i += 2;
      } else if (/[a-z]/i.test(next)) {
        const m = /^\\([a-z]+)(-?\d+)? ?/i.exec(rtf.slice(i, i + 40))!;
        const [, word, arg] = m;
        i += m[0].length;
        if (word === "par" || word === "line") {
          if (!skipped()) {
            paragraphs.push(current);
            current = "";
          }
          pendingSkip = 0;
        } else if (word === "tab") emit("\t");
        else if (word === "uc") ucSkip = Number(arg ?? 1);
        else if (word === "u") {
          const code = Number(arg);
          emit(String.fromCharCode(code < 0 ? code + 65536 : code));
          pendingSkip = ucSkip;
        } else if (SKIPPED_DESTINATIONS.has(word!)) skipping[skipping.length - 1] = true;
      } else {
        // control symbols such as \~ (non-breaking space) and \- (optional hyphen)
        if (next === "~") emit(" ");
        i += 2;
      }
    } else if (c === "\r" || c === "\n") {
      i++;
    } else {
      emit(c);
      i++;
    }
  }
  if (current.trim()) paragraphs.push(current);
  return paragraphs;
}
