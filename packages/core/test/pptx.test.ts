import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_TEMPLATES,
  parseXml,
  readPptx,
  templateSlide,
  writePptx,
  type Presentation,
  type TextBox,
} from "../src/index.ts";
import { unzipSync, strFromU8 } from "fflate";
import { deck } from "./pptxDeck.ts";

describe("parseXml", () => {
  it("reads elements, attributes, text and entities", () => {
    const doc = parseXml(
      `<?xml version="1.0"?><!-- note --><a x="1 &gt; 0" y='q'><b>T&amp;&#233;&#x41;</b><c/><![CDATA[<raw>]]></a>`,
    );
    const a = doc.children[0]!;
    expect(a.attrs).toEqual({ x: "1 > 0", y: "q" });
    expect(a.children.map((c) => c.name)).toEqual(["b", "c"]);
    expect(a.children[0]!.text).toBe("T&éA");
    expect(a.text).toBe("<raw>");
  });
});

describe("readPptx", () => {
  const { presentation, media, skipped } = readPptx(deck(), "pptx:Sunday.pptx", "Sunday");
  const [first, third] = presentation.slides;

  it("reads the shown slides in order", () => {
    expect(presentation).toMatchObject({ id: "pptx:Sunday.pptx", title: "Sunday", looping: false });
    expect(presentation.slides.map((s) => s.label)).toEqual(["Slide 1", "Slide 3"]);
  });

  it("fills placeholders from the layout and master: position, size, colour, font, bullets", () => {
    // the master's decoration (a bar) first, then the slide's title and body
    const [bar, title, body] = first!.texts;
    expect(bar!.lines).toEqual([]);
    expect(bar!.box.fill).toEqual({ kind: "color", color: "#4472c4" });
    expect(title!.lines).toEqual(["Welcome & Worship"]);
    // the title has no position of its own or in its layout: the master's
    expect(title!.box.rect.x).toBeCloseTo(838200 / 12192000);
    expect(title!.box).toMatchObject({
      align: "center",
      valign: "middle",
      color: "#1f2a44",
      font: '"Georgia", sans-serif',
      bold: false,
    });
    // 44 pt on a 13.33 in slide, as pixels of a 1920-wide one
    expect(title!.box.fontSize).toBeCloseTo((44 * 12700 * 1920) / 12192000);
    expect(body!.lines).toEqual(["• First point", "No bullet", "• Line one", "line two"]);
    expect(body!.box.rect.y).toBeCloseTo(2000000 / 6858000); // the layout's position wins over the master's
    expect(body!.box).toMatchObject({
      align: "left",
      valign: "top",
      color: "#000000",
      font: '"Verdana", sans-serif',
    });
    expect(first!.background).toEqual({ kind: "color", color: "#eeeeee" });
  });

  it("keeps pictures browsers show, and says what it left out", () => {
    expect(first!.images).toEqual([
      {
        rect: { x: 0.75, y: 0, width: 0.25, height: 0.25 },
        file: "PowerPoint/pptx-Sunday.pptx/image1.png",
      },
    ]);
    expect(media.map((m) => m.path)).toEqual(["PowerPoint/pptx-Sunday.pptx/image1.png"]);
    expect(skipped).toEqual(["1 EMF picture", "1 chart"]);
  });

  it("reads transitions and timings", () => {
    expect(first!.transition).toEqual({ kind: "blend", direction: "", durationMs: 300 });
    expect(first!.advanceMs).toBe(5000);
  });

  it("a slide's own background, text formatting and groups", () => {
    expect(third!.background).toEqual({
      kind: "gradient",
      angle: 180,
      stops: [
        { at: 0, color: "#101522" },
        { at: 1, color: "#000000" },
      ],
    });
    const amen = third!.texts.find((t) => t.lines[0] === "Amen")!;
    expect(amen.box).toMatchObject({
      align: "right",
      valign: "bottom",
      color: "#ffffff",
      font: '"Arial", sans-serif',
      bold: true,
      italic: true,
    });
    expect(amen.box.margins.left).toBe(0);
    // the group doubles its child's size and moves it
    const red = third!.texts.find(
      (t) => t.box.fill?.kind === "color" && t.box.fill.color === "#ff0000",
    )!;
    expect(red.box.rect.x).toBeCloseTo((1000000 + 500000 * 2) / 12192000);
    expect(red.box.rect.width).toBeCloseTo(1000000 / 12192000);
    expect(red.box.fillOpacity).toBe(0.5);
  });

  it("keeps a 4:3 slide's shape, centred on the 16:9 stage", () => {
    const square = readPptx(deck({ width: 9144000, height: 6858000 }), "x", "x");
    const title = square.presentation.slides[0]!.texts[1]!;
    // 4:3 at full height is 1440 of the stage's 1920 pixels: 240 on each side
    expect(title.box.rect.x).toBeCloseTo((240 + (838200 / 6858000) * 1080) / 1920);
  });

  it("refuses what isn't a presentation", () => {
    expect(() => readPptx(new Uint8Array([1, 2, 3]), "x", "x")).toThrow(
      "not a PowerPoint file (not a ZIP file)",
    );
    expect(() => readPptx(zipSync({ "a.txt": new Uint8Array([1]) }), "x", "x")).toThrow(
      "no ppt/presentation.xml",
    );
  });
});

describe("writing a presentation as a .pptx", () => {
  const box = (over: Partial<TextBox>): TextBox => ({
    rect: { x: 0.1, y: 0.2, width: 0.8, height: 0.3 },
    margins: { left: 0.01, right: 0.01, top: 0.02, bottom: 0.02 },
    align: "center",
    valign: "middle",
    fontSize: 104,
    autoFit: true,
    shadow: true,
    outline: false,
    color: "#f4d6a0",
    font: "Georgia",
    bold: true,
    italic: false,
    ...over,
  });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const presentation: Presentation = {
    id: "p",
    title: "Saved by grace",
    looping: false,
    slides: [
      {
        label: "1",
        background: {
          kind: "gradient",
          angle: 160,
          stops: [
            { color: "#4a2814", at: 0 },
            { color: "#140b06", at: 1 },
          ],
        },
        texts: [
          { box: box({}), lines: ["Saved by grace"] },
          {
            box: box({
              align: "left",
              valign: "top",
              fontSize: 84,
              shadow: false,
              outline: true,
              bold: false,
              italic: true,
              color: "#ffffff",
              font: undefined,
              fill: { kind: "color", color: "#000000" },
              fillOpacity: 0.4,
            }),
            lines: ["Through faith, & that", "not of yourselves"],
          },
        ],
        images: [{ rect: { x: 0.7, y: 0.05, width: 0.2, height: 0.2 }, file: "Images/Logo.png" }],
        transition: { kind: "cover", direction: "left", durationMs: 750 },
        advanceMs: 5000,
      },
      {
        label: "2",
        background: { kind: "video", file: "Videos/Waves.mp4", loop: true },
        texts: [],
        images: [],
      },
      {
        label: "3",
        background: null,
        texts: [],
        images: [{ rect: { x: 0, y: 0, width: 1, height: 1 }, file: "Images/Gone.png" }],
      },
    ],
  };
  const library = new Set(["Images/Logo.png", "Videos/Waves.mp4"]);
  const bytes = writePptx(presentation, (path) => (path === "Images/Logo.png" ? png : undefined));
  const { presentation: back, media } = readPptx(bytes, "p", "Saved by grace", (path) =>
    library.has(path),
  );
  const near = (a: number, b: number) => Math.abs(a - b) < 0.001;

  it("reads back as it was written: backgrounds, text and its look, pictures, transitions", () => {
    const [one, two, three] = back.slides;
    expect(one!.background).toEqual({
      kind: "gradient",
      angle: 160,
      stops: [
        { color: "#4a2814", at: 0 },
        { color: "#140b06", at: 1 },
      ],
    });
    expect(one!.texts.map((t) => t.lines)).toEqual([
      ["Saved by grace"],
      ["Through faith, & that", "not of yourselves"],
    ]);
    const [h, b] = one!.texts.map((t) => t.box);
    expect([
      h!.font,
      h!.color,
      h!.align,
      h!.valign,
      h!.bold,
      h!.italic,
      h!.shadow,
      h!.outline,
    ]).toEqual(['"Georgia", sans-serif', "#f4d6a0", "center", "middle", true, false, true, false]);
    expect(near(h!.fontSize!, 104) && near(b!.fontSize!, 84)).toBe(true);
    expect([
      b!.font,
      b!.align,
      b!.valign,
      b!.bold,
      b!.italic,
      b!.shadow,
      b!.outline,
      b!.fillOpacity,
    ]).toEqual(['"Tahoma", sans-serif', "left", "top", false, true, false, true, 0.4]);
    expect(b!.fill).toEqual({ kind: "color", color: "#000000" });
    for (const k of ["x", "y", "width", "height"] as const)
      expect(near(h!.rect[k], presentation.slides[0]!.texts[0]!.box.rect[k])).toBe(true);
    expect(near(h!.margins.left, 0.01) && near(h!.margins.top, 0.02)).toBe(true);
    // written mirrored for LibreOffice, whose save mirrors it back (pptxWrite.ts)
    expect(one!.transition).toEqual({ kind: "cover", direction: "right", durationMs: 750 });
    expect(one!.advanceMs).toBe(5000);
    // a picture this app wrote is the library's own file again, not a copy
    expect(one!.images.map((i) => i.file)).toEqual(["Images/Logo.png"]);
    expect(media).toEqual([]);
    expect(two!.background).toEqual({ kind: "video", file: "Videos/Waves.mp4", loop: true });
    expect(two!.texts).toEqual([]);
    // no background of its own: still none (the app's theme shows); a picture that isn't there is left out
    expect(three!.background).toBeNull();
    expect(three!.images).toEqual([]);
  });

  it("a picture no longer in the library comes back as a copy from the file", () => {
    const { presentation: again, media: copies } = readPptx(bytes, "p", "Saved by grace");
    expect(again.slides[0]!.images[0]!.file).toMatch(/^PowerPoint\/p\/image1\.png$/);
    expect(copies.map((m) => m.path)).toEqual(["PowerPoint/p/image1.png"]);
  });
});

describe("a presentation made in a template, as a .pptx", () => {
  const ember = BUILT_IN_TEMPLATES[3]!;
  const section = "I. Never make a decision";
  const slides = [
    templateSlide(ember, "title", ["Decision-Making"], ["Joshua 9:3-27"]),
    templateSlide(ember, "section", [section], []),
    templateSlide(
      ember,
      "point",
      ["A. Circumstantial evidence is often tainted."],
      ["(1) In Joshua’s case."],
      section,
    ),
    templateSlide(ember, "quote", [], ["“Circumstantial evidence.”"], section),
  ];
  const bytes = writePptx(
    { id: "p", title: "T", looping: false, slides, templateId: ember.id },
    () => undefined,
    ember,
  );
  const zip = unzipSync(bytes);
  const xml = (path: string) => strFromU8(zip[path]!);

  it("has the template's master and a layout for each kind of slide, each slide on its own", () => {
    const names = Object.keys(zip)
      .filter((k) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(k))
      .map((k) => /cSld name="([^"]+)"/.exec(xml(k))![1]);
    expect(names.sort()).toEqual([
      "Blank",
      "Closing",
      "Point",
      "Quotation",
      "Section",
      "Text",
      "Title",
    ]);
    const layoutOf = (n: number) =>
      /cSld name="([^"]+)"/.exec(
        xml(
          `ppt/slideLayouts/${/slideLayout\d+\.xml/.exec(xml(`ppt/slides/_rels/slide${n}.xml.rels`))![0]}`,
        ),
      )![1];
    expect([1, 2, 3, 4].map(layoutOf)).toEqual(["Title", "Section", "Point", "Quotation"]);
    // the master: the template's background, its type as the title and text styles
    expect(xml("ppt/slideMasters/slideMaster1.xml")).toContain('<a:srgbClr val="17120F">');
    expect(xml("ppt/slideMasters/slideMaster1.xml")).toMatch(
      /<p:titleStyle><a:lvl1pPr[^>]*><a:buNone\/><a:defRPr sz="4000" b="1"/,
    );
    // the rules and bars are the layout's, not the slide's
    expect(xml("ppt/slides/slide3.xml")).not.toContain('val="B3461F"');
    expect(
      xml(
        `ppt/slideLayouts/${/slideLayout\d+\.xml/.exec(xml("ppt/slides/_rels/slide3.xml.rels"))![0]}`,
      ),
    ).toContain('val="B3461F"');
  });

  it("reads back as it was made: the layouts' rules and bars on its slides", () => {
    const back = readPptx(bytes, "p", "T").presentation.slides;
    const look = (s: (typeof slides)[number]) => ({
      background: s.background,
      parts: s.texts
        .map((t) =>
          JSON.stringify({
            lines: t.lines,
            fill: t.box.fill ?? null,
            x: t.box.rect.x.toFixed(3),
            y: t.box.rect.y.toFixed(3),
            w: t.box.rect.width.toFixed(3),
          }),
        )
        .sort(),
    });
    expect(back.map(look)).toEqual(slides.map(look));
  });

  it("without a template, a plain master and one blank layout, as before", () => {
    const plain = unzipSync(
      writePptx({ id: "p", title: "T", looping: false, slides }, () => undefined),
    );
    expect(Object.keys(plain).filter((k) => /slideLayout\d+\.xml$/.test(k))).toEqual([
      "ppt/slideLayouts/slideLayout1.xml",
    ]);
  });
});
