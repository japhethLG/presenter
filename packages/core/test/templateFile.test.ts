import { readFileSync } from "node:fs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_TEMPLATES,
  DESIGN_LAYOUTS,
  designFrame,
  framesFromFile,
  templateFileOf,
  templateSlide,
  writePptx,
  readPptx,
  type DesignFrame,
  type TextBox,
} from "../src/index.ts";

const r = (n: number) => Math.round(n * 1000) / 1000;
const style = (b: TextBox | undefined) =>
  b && {
    x: r(b.rect.x),
    w: r(b.rect.width),
    font: (b.font ?? "").split(",")[0]!.replace(/"/g, ""),
    color: b.color,
    size: Math.round(b.fontSize ?? 0),
    bold: b.bold,
    italic: b.italic,
    align: b.align,
    valign: b.valign,
  };
/** What a frame lays out: a bar's text style shows nothing, and a point's heading height and text top follow the heading's lines. */
const sig = (f: DesignFrame, layout: string) => ({
  background: f.background,
  decorations: f.decorations.map((d) =>
    d.lines.length
      ? { ...style(d.box), lines: d.lines }
      : {
          x: r(d.box.rect.x),
          y: r(d.box.rect.y),
          w: r(d.box.rect.width),
          h: r(d.box.rect.height),
          fill: d.box.fill,
        },
  ),
  images: f.images,
  heading: f.heading && { ...style(f.heading), y: r(f.heading.rect.y) },
  body: f.body && {
    ...style(f.body),
    bottom: r(f.body.rect.y + f.body.rect.height),
    ...(layout === "point" ? {} : { y: r(f.body.rect.y) }),
  },
  label: f.label && { ...style(f.label), y: r(f.label.rect.y) },
});
const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`fixtures/${name}-template-libreoffice.pptx`, import.meta.url)),
  );
const [, , midnight, ember] = BUILT_IN_TEMPLATES;

describe("slide templates as files, edited in LibreOffice", () => {
  it("a built-in's file reads back as its own design, written here and saved by LibreOffice alike", () => {
    for (const t of BUILT_IN_TEMPLATES) {
      const { frames, fallbacks } = framesFromFile(templateFileOf(t), t);
      expect(fallbacks).toEqual([]);
      for (const { id } of DESIGN_LAYOUTS)
        expect(sig(frames[id], id), `${t.title} ${id}`).toEqual(sig(designFrame(t.look!, id), id));
    }
    for (const [name, t] of [
      ["ember", ember!],
      ["midnight", midnight!],
    ] as const) {
      const { frames, fallbacks } = framesFromFile(fixture(name), t);
      expect(fallbacks).toEqual([]);
      for (const { id } of DESIGN_LAYOUTS)
        expect(sig(frames[id], id), `${name} ${id} (LibreOffice)`).toEqual(
          sig(designFrame(t.look!, id), id),
        );
    }
  });

  // the LibreOffice-saved Ember, edited as a church would in Impress
  const zip = unzipSync(fixture("ember"));
  const slide = (n: number) => strFromU8(zip[`ppt/slides/slide${n}.xml`]!);
  /** The shape named `name` on a slide, as written. */
  const shape = (xml: string, name: string) =>
    new RegExp(`<p:sp><p:nvSpPr><p:cNvPr id="\\d+" name="${name}"[\\s\\S]*?</p:sp>`).exec(xml)![0];
  const edited = { ...zip };
  // the point's heading in gold, its text box lower
  const point = slide(3);
  const heading = shape(point, "Presenter heading");
  const text = shape(point, "Presenter text");
  edited["ppt/slides/slide3.xml"] = strToU8(
    point
      .replace(
        heading,
        heading.replace(/<a:srgbClr val="[0-9a-fA-F]{6}"\/>/g, '<a:srgbClr val="E8B34A"/>'),
      )
      .replace(
        text,
        text.replace(
          /<a:off x="(\d+)" y="(\d+)"\/>/,
          (_, x, y) => `<a:off x="${x}" y="${Number(y) + 342900}"/>`,
        ),
      ),
  );
  // the section's heading box deleted
  edited["ppt/slides/slide2.xml"] = strToU8(
    slide(2).replace(shape(slide(2), "Presenter heading"), ""),
  );
  // a logo on the title
  const PNG = Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
  edited["ppt/media/logo.png"] = PNG;
  edited["ppt/slides/_rels/slide1.xml.rels"] = strToU8(
    strFromU8(zip["ppt/slides/_rels/slide1.xml.rels"]!).replace(
      "</Relationships>",
      '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/></Relationships>',
    ),
  );
  edited["ppt/slides/slide1.xml"] = strToU8(
    slide(1).replace(
      "</p:spTree>",
      '<p:pic><p:nvPicPr><p:cNvPr id="90" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="10668000" y="304800"/><a:ext cx="1066800" cy="1066800"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree>',
    ),
  );
  edited["[Content_Types].xml"] = strToU8(
    strFromU8(zip["[Content_Types].xml"]!).replace(
      "<Default ",
      '<Default Extension="png" ContentType="image/png"/><Default ',
    ),
  );
  const { frames, fallbacks, media } = framesFromFile(zipSync(edited), ember!);

  it("what is edited changes, and only that", () => {
    const want = (id: (typeof DESIGN_LAYOUTS)[number]["id"]) =>
      sig(designFrame(ember!.look!, id), id);
    expect(sig(frames.point, "point").heading).toEqual({
      ...want("point").heading,
      color: "#e8b34a",
    });
    expect(r(frames.point.body!.rect.y)).toBe(
      r(designFrame(ember!.look!, "point").body!.rect.y - 0.014 + 0.05),
    );
    // the text box moved down whole
    const body = want("point").body!;
    expect({ ...sig(frames.point, "point"), heading: undefined }).toEqual({
      ...want("point"),
      heading: undefined,
      body: { ...body, bottom: r(body.bottom + 0.05) },
    });
    for (const id of ["text", "quote", "closing"] as const)
      expect(sig(frames[id], id)).toEqual(want(id));
    // the logo, kept with the template
    expect(frames.title.images).toEqual([
      {
        rect: { x: 0.875, y: 0.044444444444444446, width: 0.0875, height: 0.15555555555555556 },
        file: "Templates/template-warm/logo.png",
      },
    ]);
    expect(media.map((m) => m.path)).toEqual(["Templates/template-warm/logo.png"]);
  });

  it("a box the example lost is the design's again, and said", () => {
    expect(fallbacks).toEqual(["section"]);
    expect(sig(frames.section, "section").heading).toEqual(
      sig(designFrame(ember!.look!, "section"), "section").heading,
    );
  });

  it("a presentation made in an edited template is laid out by it, and its file's layouts carry it", () => {
    const t = { ...ember!, frames };
    const deck = [
      templateSlide(t, "title", ["Decision-Making"], ["Joshua 9:3-27"]),
      templateSlide(
        t,
        "point",
        ["A. Circumstantial evidence"],
        ["(1) In Joshua’s case"],
        "I. Never",
      ),
    ];
    expect(deck[0]!.images.map((i) => i.file)).toEqual(["Templates/template-warm/logo.png"]);
    expect(deck[1]!.texts.find((x) => x.role === "heading")!.box.color).toBe("#e8b34a");
    const bytes = writePptx(
      { id: "p", title: "T", looping: false, slides: deck, templateId: t.id },
      (path) => (path.endsWith(".png") ? PNG : undefined),
      t,
    );
    const back = readPptx(bytes, "p", "T", (path) => path.startsWith("Templates/")).presentation
      .slides;
    // the logo is the title layout's, the gold heading the slide's own
    expect(back[0]!.images.map((i) => i.file)).toEqual(["Templates/template-warm/logo.png"]);
    expect(back[1]!.texts.find((x) => x.lines[0] === "A. Circumstantial evidence")!.box.color).toBe(
      "#e8b34a",
    );
  });
});
