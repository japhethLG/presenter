// A presentation as a PowerPoint (.pptx) file, for LibreOffice to edit: the
// slides the AI makes from a document, a new presentation, and an EasyWorship
// presentation the first time it is edited. From then on the file is the
// presentation; it is read again (pptx.ts) each time it is saved.
//
// Each slide is written as what it shows: its background, then text boxes
// and pictures of its own (no placeholders), on a 16:9 slide. What
// LibreOffice would lose on saving is kept where it keeps it (tried on its
// saves): a picture's library path in its description (alt text), so reading
// the file again finds the same file instead of a copy; a text shadow, which
// it drops, in the box's name; and a video background, which PowerPoint can't
// have, as a black background and an empty shape named after the video.
import { zipSync } from "fflate";
import type { Fill, Presentation, PresentationSlide, TextBox } from "./model.ts";
import { DEFAULT_TRANSITION, type Transition } from "./transitions.ts";

/** The slide, in EMU (914 400 an inch): 13.333" × 7.5", PowerPoint's 16:9. */
export const SLIDE_W = 12192000;
export const SLIDE_H = 6858000;
/** What a picture's description starts with when it names a library file. */
export const LIBRARY_MARK = "presenter:";
/** The name of the shape that stands for a video background, before the video's library path. */
export const VIDEO_BACKGROUND = "Presenter video background: ";
/** The theme's name, which LibreOffice keeps: on a slide without a background of its own, the app's theme shows. */
export const THEME_NAME = "Presenter";
/** The end of a text box's name when its text has a shadow. */
export const SHADOW_MARK = " (shadow)";

const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"`;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
const CT = "application/vnd.openxmlformats-officedocument.presentationml";
/** The stage is 1920 wide; a stage pixel is half a point on the slide. */
const PT_PER_PX = SLIDE_W / 1920 / 12700;
/** EasyWorship's text, when a box has no size of its own (it fits the box on the screen). */
const DEFAULT_PT = 44;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const emu = (fraction: number, of: number) => Math.round(fraction * of);
const hex = (color: string | undefined, fallback: string) => {
  const c = (color ?? fallback).replace("#", "");
  return (c.length === 3 ? c.replace(/./g, "$&$&") : c.slice(0, 6)).toUpperCase();
};
/** A font by its family alone: `"Georgia", sans-serif` is Georgia; the app's own is Tahoma. */
const family = (font: string | undefined) => font?.split(",")[0]!.trim().replace(/^["']|["']$/g, "") || "Tahoma";
const rels = (list: [string, string, string][]) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="${type.startsWith("http") ? type : `${REL}/${type}`}" Target="${esc(target)}"/>`)
    .join("")}</Relationships>`;
const xfrm = (r: { x: number; y: number; width: number; height: number }) =>
  `<a:xfrm><a:off x="${emu(r.x, SLIDE_W)}" y="${emu(r.y, SLIDE_H)}"/><a:ext cx="${Math.max(1, emu(r.width, SLIDE_W))}" cy="${Math.max(1, emu(r.height, SLIDE_H))}"/></a:xfrm>`;
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp" };

/**
 * The presentation as a .pptx. `fileOf` gives a picture's bytes by its library
 * path; a picture it doesn't have is left out.
 */
export function writePptx(p: Presentation, fileOf: (path: string) => Uint8Array | undefined): Uint8Array {
  const parts: Record<string, Uint8Array> = {};
  const put = (path: string, text: string) => (parts[path] = new TextEncoder().encode(text));
  const media = new Map<string, string>(); // library path → part
  const mediaPart = (path: string) => {
    if (media.has(path)) return media.get(path);
    const ext = path.split(".").pop()!.toLowerCase();
    const bytes = MIME[ext] && fileOf(path);
    if (!bytes) return undefined;
    const part = `ppt/media/image${media.size + 1}.${ext}`;
    parts[part] = bytes;
    media.set(path, part);
    return part;
  };

  p.slides.forEach((slide, i) => {
    const slideRels: [string, string, string][] = [["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"]];
    const picture = (path: string) => {
      const part = mediaPart(path);
      if (!part) return undefined;
      const id = `rId${slideRels.length + 1}`;
      slideRels.push([id, "image", `../${part.slice("ppt/".length)}`]);
      return id;
    };
    put(`ppt/slides/slide${i + 1}.xml`, slideXml(slide, picture));
    put(`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels(slideRels));
  });

  const exts = new Set([...media.values()].map((part) => part.split(".").pop()!));
  put(
    "[Content_Types].xml",
    `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>${[...exts]
      .map((e) => `<Default Extension="${e}" ContentType="${MIME[e]}"/>`)
      .join("")}<Override PartName="/ppt/presentation.xml" ContentType="${CT}.presentation.main+xml"/><Override PartName="/ppt/presProps.xml" ContentType="${CT}.presProps+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT}.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${p.slides
      .map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${CT}.slide+xml"/>`)
      .join("")}</Types>`,
  );
  put("_rels/.rels", rels([["rId1", "officeDocument", "ppt/presentation.xml"], ["rId2", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"]]));
  put(
    "docProps/core.xml",
    `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(p.title)}</dc:title></cp:coreProperties>`,
  );
  put(
    "ppt/presentation.xml",
    `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${p.slides
      .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 4}"/>`)
      .join("")}</p:sldIdLst><p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  );
  put(
    "ppt/_rels/presentation.xml.rels",
    rels([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "theme", "theme/theme1.xml"], ["rId3", "presProps", "presProps.xml"], ...p.slides.map((_, i): [string, string, string] => [`rId${i + 4}`, "slide", `slides/slide${i + 1}.xml`])]),
  );
  put("ppt/presProps.xml", `${XML}<p:presentationPr ${NS}/>`);
  put("ppt/slideMasters/slideMaster1.xml", MASTER);
  put("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]]));
  put("ppt/slideLayouts/slideLayout1.xml", LAYOUT);
  put("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]]));
  put("ppt/theme/theme1.xml", THEME);
  return zipSync(parts);
}

const EMPTY_TREE = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;

function slideXml(slide: PresentationSlide, picture: (path: string) => string | undefined): string {
  let id = 2;
  const shapes: string[] = [];
  const bg = slide.background;
  // a video can't be a background in PowerPoint: black, and a shape that names it
  if (bg?.kind === "video")
    shapes.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="${esc(VIDEO_BACKGROUND + bg.file)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm({ x: 0, y: 0, width: 1, height: 1 })}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`);
  const background = bg?.kind === "video" ? ({ kind: "color", color: "#000000" } satisfies Fill) : bg;
  const bgXml = background ? fillXml(background, picture) : undefined;

  // a document's page shows as its picture
  const images = slide.page ? [{ rect: { x: 0, y: 0, width: 1, height: 1 }, file: slide.page.file }] : slide.images;
  for (const image of images) {
    const rid = picture(image.file);
    if (rid)
      shapes.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id++}" descr="${esc(LIBRARY_MARK + image.file)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(image.rect)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
  }
  for (const t of slide.texts) shapes.push(textXml(id++, t.box, t.lines, picture));

  return `${XML}<p:sld ${NS}><p:cSld>${bgXml ? `<p:bg><p:bgPr>${bgXml}<a:effectLst/></p:bgPr></p:bg>` : ""}<p:spTree>${EMPTY_TREE}${shapes.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transitionXml(slide.transition, slide.advanceMs)}</p:sld>`;
}

function fillXml(fill: Fill, picture: (path: string) => string | undefined, alpha = 1): string | undefined {
  const a = alpha < 1 ? `<a:alpha val="${Math.round(alpha * 100000)}"/>` : "";
  if (fill.kind === "color") return `<a:solidFill><a:srgbClr val="${hex(fill.color, "#000000")}">${a}</a:srgbClr></a:solidFill>`;
  if (fill.kind === "gradient") {
    // CSS's 90° runs left to right, PowerPoint's 0°
    const ang = ((((fill.angle - 90) % 360) + 360) % 360) * 60000;
    return `<a:gradFill rotWithShape="0"><a:gsLst>${fill.stops.map((s) => `<a:gs pos="${Math.round(s.at * 100000)}"><a:srgbClr val="${hex(s.color, "#000000")}">${a}</a:srgbClr></a:gs>`).join("")}</a:gsLst><a:lin ang="${ang}" scaled="0"/></a:gradFill>`;
  }
  if (fill.kind === "image") {
    const rid = picture(fill.file);
    return rid ? `<a:blipFill rotWithShape="0"><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>` : undefined;
  }
  return undefined;
}

function textXml(id: number, box: TextBox, lines: string[], picture: (path: string) => string | undefined): string {
  const fill = box.fill ? fillXml(box.fill, picture, box.fillOpacity ?? 1) : undefined;
  const pt = box.fontSize ? box.fontSize * PT_PER_PX : DEFAULT_PT;
  const anchor = box.valign === "top" ? "t" : box.valign === "bottom" ? "b" : "ctr";
  const algn = box.align === "center" ? "ctr" : box.align === "right" ? "r" : "l";
  const m = box.margins;
  const run =
    `<a:rPr lang="en-US" sz="${Math.round(pt * 100)}" b="${box.bold === false ? 0 : 1}" i="${box.italic ? 1 : 0}">` +
    (box.outline ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>` : "") +
    `<a:solidFill><a:srgbClr val="${hex(box.color, "#ffffff")}"/></a:solidFill>` +
    (box.shadow ? `<a:effectLst><a:outerShdw blurRad="38100" dist="38100" dir="2700000" algn="tl"><a:srgbClr val="000000"><a:alpha val="80000"/></a:srgbClr></a:outerShdw></a:effectLst>` : "") +
    `<a:latin typeface="${esc(family(box.font))}"/></a:rPr>`;
  const paragraphs = (lines.length ? lines : [""])
    .map((line) => `<a:p><a:pPr algn="${algn}"><a:buNone/></a:pPr>${line ? `<a:r>${run}<a:t>${esc(line)}</a:t></a:r>` : ""}<a:endParaRPr${run.slice("<a:rPr".length, run.indexOf(">"))}/></a:p>`)
    .join("");
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}${box.shadow ? SHADOW_MARK : ""}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr>${xfrm(box.rect)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill ?? "<a:noFill/>"}<a:ln><a:noFill/></a:ln></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" lIns="${emu(m.left, SLIDE_W)}" tIns="${emu(m.top, SLIDE_H)}" rIns="${emu(m.right, SLIDE_W)}" bIns="${emu(m.bottom, SLIDE_H)}" anchor="${anchor}">${box.autoFit ? "<a:normAutofit/>" : "<a:noAutofit/>"}</a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`
  );
}

const EFFECTS: Partial<Record<Transition["kind"], string>> = { blend: "fade", push: "push", cover: "cover", reveal: "pull", wipe: "wipe", iris: "circle", none: "cut" };
const DIRS: Record<string, string> = { left: "l", right: "r", up: "u", down: "d" };
/** LibreOffice saves a push, cover or pull from the left as from the right, and back: written mirrored, it comes back as it was. */
const MIRRORED: Record<string, string> = { l: "r", r: "l" };

/**
 * The slide's transition in and its automatic advance; PowerPoint 2010's exact
 * duration, with a speed for older readers. LibreOffice keeps an advance only
 * with a transition: a slide that goes on by itself without one of its own
 * gets the app's default.
 */
function transitionXml(transition: Transition | undefined, advanceMs: number | undefined) {
  const t = transition ?? (advanceMs ? DEFAULT_TRANSITION : undefined);
  if (!t) return "";
  const effect = t && EFFECTS[t.kind];
  const d = t && DIRS[t.direction];
  const dir = d && ["push", "cover", "pull", "wipe"].includes(effect ?? "") ? ` dir="${effect !== "wipe" ? (MIRRORED[d] ?? d) : d}"` : "";
  const inner = effect ? `<p:${effect}${dir}/>` : "";
  const adv = advanceMs ? ` advTm="${Math.round(advanceMs)}"` : "";
  const spd = t.durationMs <= 400 ? "fast" : t.durationMs >= 900 ? "slow" : "med";
  return `<mc:AlternateContent><mc:Choice Requires="p14"><p:transition spd="${spd}" p14:dur="${Math.round(t.durationMs)}"${adv}>${inner}</p:transition></mc:Choice><mc:Fallback><p:transition spd="${spd}"${adv}>${inner}</p:transition></mc:Fallback></mc:AlternateContent>`;
}

// The master and its one blank layout: a black slide; every slide's text and
// pictures are its own.
const MASTER = `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="3200"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
const LAYOUT = `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
const scheme = (name: string, color: string) => `<a:${name}><a:srgbClr val="${color}"/></a:${name}>`;
const THEME = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${THEME_NAME}"><a:themeElements><a:clrScheme name="Presenter">${scheme("dk1", "000000")}${scheme("lt1", "FFFFFF")}${scheme("dk2", "1F2A44")}${scheme("lt2", "EEEEEE")}${scheme("accent1", "4472C4")}${scheme("accent2", "ED7D31")}${scheme("accent3", "A5A5A5")}${scheme("accent4", "FFC000")}${scheme("accent5", "5B9BD5")}${scheme("accent6", "70AD47")}${scheme("hlink", "0563C1")}${scheme("folHlink", "954F72")}</a:clrScheme><a:fontScheme name="Presenter"><a:majorFont><a:latin typeface="Tahoma"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Tahoma"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Presenter"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
