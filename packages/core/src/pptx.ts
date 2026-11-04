// PowerPoint (.pptx) files as presentations: each slide's background, text
// boxes and pictures, placed as PowerPoint places them. A .pptx is a ZIP of
// XML parts (Office Open XML, ECMA-376):
//
//   ppt/presentation.xml          the slide size and the slides in order
//   ppt/slides/slideN.xml         a slide's shapes; its _rels name its layout and pictures
//   ppt/slideLayouts/…, slideMasters/…   placeholders' positions and text styles, backgrounds
//   ppt/theme/themeN.xml          the colour scheme and fonts
//
// What a slide shows of its own is read; what it leaves out comes from its
// layout, then its master, as in PowerPoint. Kept per text box: one font,
// size, colour, weight and alignment (from its first run), and its lines;
// bullets become "• ". Left out: charts, tables, SmartArt, WordArt effects,
// rotation, cropping, animations and video, and pictures browsers can't show
// (EMF, WMF, TIFF).
//
// What a deck shows is LibreOffice's drawing of the file (PresentationSlide
// drawn, useOperator's drawnSlides); this reading gives its words, its
// transitions and advance, and the app's own drawing where LibreOffice can't
// run, till it has drawn, and for a slide with a video.
import { unzipSync } from "fflate";
import type { MediaFile } from "./ew/package.ts";
import type { Fill, Presentation, PresentationSlide, Rect, TextBox } from "./model.ts";
import { BOX_NAMES, LIBRARY_MARK, SHADOW_MARK, THEME_NAME, VIDEO_BACKGROUND } from "./pptxWrite.ts";
import type { Transition } from "./transitions.ts";
import { child, children, descendants, parseXml, type XmlElement } from "./xml.ts";

export interface PptxImport {
  presentation: Presentation;
  /** The pictures, at the paths the slides name. */
  media: MediaFile[];
  /** What could not be shown, for the operator: "3 charts", "1 EMF picture". */
  skipped: string[];
  /** The name of each slide's layout, in the slides' order ("Point"), for a template's examples. */
  layouts: string[];
}

const STAGE_W = 1920;
const STAGE_H = 1080;
const SHOWN = /\.(png|jpe?g|gif|bmp|svg|webp)$/i;

/**
 * Reads a .pptx; `id` and `title` name the presentation (its file name,
 * usually). A picture this app wrote names its library file (pptxWrite.ts):
 * when `inLibrary` has it, the slide shows that file rather than a copy.
 */
export function readPptx(
  bytes: Uint8Array,
  id: string,
  title: string,
  inLibrary: (path: string) => boolean = () => false,
): PptxImport {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(bytes);
  } catch {
    throw new Error("not a PowerPoint file (not a ZIP file)");
  }
  const text = (path: string) => (zip[path] ? new TextDecoder().decode(zip[path]) : undefined);
  const xml = (path: string) => {
    const t = text(path);
    return t ? parseXml(t) : undefined;
  };
  const pres = xml("ppt/presentation.xml");
  if (!pres) throw new Error("not a PowerPoint presentation (no ppt/presentation.xml)");

  /** A part's relationships: id → target path, resolved against the part's folder. */
  const rels = (part: string) => {
    const dir = part.slice(0, part.lastIndexOf("/"));
    const file = `${dir}/_rels/${part.slice(dir.length + 1)}.rels`;
    const out = new Map<string, { target: string; type: string; external: boolean }>();
    for (const r of descendants(xml(file), "Relationship")) {
      const external = r.attrs.TargetMode === "External";
      out.set(r.attrs.Id!, {
        target: external ? r.attrs.Target! : resolve(dir, r.attrs.Target!),
        type: r.attrs.Type ?? "",
        external,
      });
    }
    return out;
  };
  const relOfType = (part: string, kind: string) =>
    [...rels(part).values()].find((r) => r.type.endsWith(`/${kind}`))?.target;

  // The slide, scaled into the 16:9 stage and centred: a 4:3 deck keeps its
  // shape, with its background filling the sides.
  const size = child(pres, "p:presentation/p:sldSz");
  const slideW = Number(size?.attrs.cx ?? 12192000);
  const slideH = Number(size?.attrs.cy ?? 6858000);
  const scale = Math.min(STAGE_W / slideW, STAGE_H / slideH);
  const ox = (STAGE_W - slideW * scale) / 2;
  const oy = (STAGE_H - slideH * scale) / 2;
  const px = (emu: number) => emu * scale;
  const rectOf = (x: number, y: number, w: number, h: number): Rect => ({
    x: (ox + px(x)) / STAGE_W,
    y: (oy + px(y)) / STAGE_H,
    width: px(w) / STAGE_W,
    height: px(h) / STAGE_H,
  });

  const skipped = new Map<string, number>();
  const skip = (what: string) => skipped.set(what, (skipped.get(what) ?? 0) + 1);
  const media = new Map<string, MediaFile>();
  const folder = `PowerPoint/${id.replace(/[^\w.-]+/g, "-")}`;
  /** A picture part, kept as media; its path, or undefined when browsers can't show it. */
  const picture = (target: string | undefined) => {
    if (!target || !zip[target]) return undefined;
    if (!SHOWN.test(target)) {
      skip(`${target.split(".").pop()!.toUpperCase()} picture`);
      return undefined;
    }
    const path = `${folder}/${target.split("/").pop()}`;
    media.set(path, { path, bytes: zip[target]! });
    return path;
  };

  const presRels = rels("ppt/presentation.xml");
  const slideParts = children(child(pres, "p:presentation/p:sldIdLst"), "p:sldId")
    .map((s) => presRels.get(s.attrs["r:id"]!)?.target)
    .filter((t): t is string => Boolean(t && zip[t]));

  const slides: PresentationSlide[] = [];
  const layoutNames: string[] = [];
  for (const [n, part] of slideParts.entries()) {
    const slide = xml(part)!;
    const root = child(slide, "p:sld");
    if (root?.attrs.show === "0") continue; // hidden in the slide show
    const layoutPart = relOfType(part, "slideLayout");
    const masterPart = layoutPart && relOfType(layoutPart, "slideMaster");
    const themePart = masterPart && relOfType(masterPart, "theme");
    const layout = layoutPart ? xml(layoutPart) : undefined;
    const master = masterPart ? xml(masterPart) : undefined;
    const theme = themePart ? xml(themePart) : undefined;
    const ctx = new Context(theme, master, px);

    // the background: the slide's own, else its layout's, else its master's
    const bgOf = (doc: XmlElement | undefined, docPart: string | undefined) => {
      const bg = child(doc?.children[0], "p:cSld/p:bg");
      if (!bg || !docPart) return undefined;
      const props = child(bg, "p:bgPr");
      if (props) return ctx.fill(props, (rid) => picture(rels(docPart).get(rid)?.target));
      const ref = child(bg, "p:bgRef");
      const color = ref && ctx.color(ref);
      return color ? ({ kind: "color", color } satisfies Fill) : undefined;
    };
    // none of its own on a slide this app wrote: the theme's shows, as before (pptxWrite.ts)
    const background =
      bgOf(slide, part) ??
      (child(theme, "a:theme")?.attrs.name === THEME_NAME
        ? null
        : (bgOf(layout, layoutPart) ??
          bgOf(master, masterPart) ??
          ({ kind: "color", color: "#ffffff" } satisfies Fill)));

    const out: PresentationSlide = { label: `Slide ${n + 1}`, background, texts: [], images: [] };
    /** The library file a picture's description names (pptxWrite.ts), if it is still there. */
    const libraryFile = (shape: XmlElement) => {
      const descr = child(shape, "p:nvPicPr/p:cNvPr")?.attrs.descr ?? "";
      const path = descr.startsWith(LIBRARY_MARK) ? descr.slice(LIBRARY_MARK.length) : "";
      return path && inLibrary(path) ? path : undefined;
    };
    // shapes from the layout and master that aren't placeholders show on every slide (logos, bars)
    const layers: [XmlElement | undefined, string | undefined, boolean][] = [];
    if (child(root, "p:cSld") && root?.attrs.showMasterSp !== "0") {
      if (child(layout, "p:sldLayout")?.attrs.showMasterSp !== "0")
        layers.push([master, masterPart, true]);
      layers.push([layout, layoutPart, true]);
    }
    layers.push([slide, part, false]);
    for (const [doc, docPart, decorOnly] of layers) {
      if (!doc || !docPart) continue;
      const docRels = rels(docPart);
      const tree = child(doc.children[0], "p:cSld/p:spTree");
      walkShapes(tree, identity, (shape, place) => {
        const ph = child(shape, "p:nvSpPr/p:nvPr/p:ph") ?? child(shape, "p:nvPicPr/p:nvPr/p:ph");
        if (decorOnly && ph) return; // a layout's placeholders are filled in by the slide
        if (shape.name === "p:pic") {
          if (child(shape, "p:nvPicPr/p:nvPr/a:videoFile")) return void skip("video");
          if (child(shape, "p:nvPicPr/p:nvPr/a:audioFile")) return void skip("sound");
          const file =
            libraryFile(shape) ??
            picture(docRels.get(child(shape, "p:blipFill/a:blip")?.attrs["r:embed"] ?? "")?.target);
          const xf = ctx.xfrm(shape, ph, layout, master, place);
          if (file && xf) out.images.push({ rect: rectOf(...xf), file });
          return;
        }
        if (shape.name === "p:graphicFrame") {
          const uri = child(shape, "a:graphic/a:graphicData")?.attrs.uri ?? "";
          return void skip(
            uri.endsWith("/chart")
              ? "chart"
              : uri.endsWith("/table")
                ? "table"
                : uri.includes("diagram")
                  ? "SmartArt"
                  : "object",
          );
        }
        if (shape.name !== "p:sp") return;
        // a video background this app wrote as a shape named after it
        const name = child(shape, "p:nvSpPr/p:cNvPr")?.attrs.name ?? "";
        if (name.startsWith(VIDEO_BACKGROUND)) {
          const video = name.slice(VIDEO_BACKGROUND.length);
          if (inLibrary(video)) out.background = { kind: "video", file: video, loop: true };
          return;
        }
        const xf = ctx.xfrm(shape, ph, layout, master, place);
        if (!xf) return;
        const text = ctx.text(shape, ph, layout, master);
        const spPr = child(shape, "p:spPr");
        const fill = spPr && ctx.fill(spPr, (rid) => picture(docRels.get(rid)?.target));
        // a box this app named (a heading, the text, a label) is kept even emptied: a template's example
        const role = decorOnly
          ? undefined
          : (Object.keys(BOX_NAMES) as (keyof typeof BOX_NAMES)[]).find((r) =>
              name.startsWith(BOX_NAMES[r]),
            );
        if (!text.lines.length && !fill && !role) return;
        const box: TextBox = {
          rect: rectOf(...xf),
          margins: text.margins,
          align: text.align,
          valign: text.valign,
          fontSize: text.size,
          autoFit: true,
          shadow: text.shadow || name.endsWith(SHADOW_MARK),
          outline: text.outline,
          color: text.color,
          font: text.font,
          bold: text.bold,
          italic: text.italic,
          ...(fill ? { fill, fillOpacity: ctx.alpha(spPr!) } : {}),
        };
        out.texts.push(role ? { box, lines: text.lines, role } : { box, lines: text.lines });
      });
    }
    // PowerPoint 2010 and LibreOffice give the exact duration in a part older readers skip
    const alt = child(root, "mc:AlternateContent");
    const t = ctx.transition(
      child(root, "p:transition") ??
        child(alt, "mc:Choice/p:transition") ??
        child(alt, "mc:Fallback/p:transition"),
    );
    if (t.transition) out.transition = t.transition;
    if (t.advanceMs) out.advanceMs = t.advanceMs;
    slides.push(out);
    layoutNames.push(child(layout?.children[0], "p:cSld")?.attrs.name ?? "");
  }

  return {
    layouts: layoutNames,
    presentation: { id, title, slides, looping: false },
    media: [...media.values()],
    skipped: [...skipped].map(([what, n]) => `${n} ${what}${n === 1 ? "" : "s"}`),
  };
}

function resolve(dir: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = dir.split("/");
  for (const p of target.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== ".") parts.push(p);
  }
  return parts.join("/");
}

// ---- shapes, through groups

/** Maps a shape's own coordinates to the slide's (groups scale and move their children). */
type Place = (x: number, y: number, w: number, h: number) => [number, number, number, number];
const identity: Place = (x, y, w, h) => [x, y, w, h];

function walkShapes(
  tree: XmlElement | undefined,
  place: Place,
  visit: (shape: XmlElement, place: Place) => void,
) {
  for (const shape of tree?.children ?? []) {
    if (shape.name === "p:grpSp") {
      const xf = child(shape, "p:grpSpPr/a:xfrm");
      const [off, ext, chOff, chExt] = ["a:off", "a:ext", "a:chOff", "a:chExt"].map(
        (n) => child(xf, n)?.attrs,
      );
      const sx = Number(ext?.cx ?? 1) / (Number(chExt?.cx ?? ext?.cx ?? 1) || 1);
      const sy = Number(ext?.cy ?? 1) / (Number(chExt?.cy ?? ext?.cy ?? 1) || 1);
      const inner: Place = (x, y, w, h) =>
        place(
          Number(off?.x ?? 0) + (x - Number(chOff?.x ?? 0)) * sx,
          Number(off?.y ?? 0) + (y - Number(chOff?.y ?? 0)) * sy,
          w * sx,
          h * sy,
        );
      walkShapes(shape, inner, visit);
    } else visit(shape, place);
  }
}

// ---- styles: what a slide inherits from its layout, master and theme

interface TextLook {
  lines: string[];
  align: TextBox["align"];
  valign: NonNullable<TextBox["valign"]>;
  size: number;
  color: string;
  font: string;
  bold: boolean;
  italic: boolean;
  shadow: boolean;
  outline: boolean;
  margins: TextBox["margins"];
}

class Context {
  private scheme = new Map<string, string>();
  /** bg1, tx1… to the scheme's colours; a master can remap them. */
  private map: Record<string, string> = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
  private fonts: { major: string; minor: string };
  private master: XmlElement | undefined;
  private px: (emu: number) => number;
  constructor(
    theme: XmlElement | undefined,
    master: XmlElement | undefined,
    px: (emu: number) => number,
  ) {
    this.master = master;
    this.px = px;
    const elements = child(theme, "a:theme/a:themeElements");
    for (const c of child(elements, "a:clrScheme")?.children ?? []) {
      const v = child(c, "a:srgbClr")?.attrs.val ?? child(c, "a:sysClr")?.attrs.lastClr;
      if (v) this.scheme.set(c.name.replace("a:", ""), `#${v.toLowerCase()}`);
    }
    Object.assign(this.map, child(master, "p:sldMaster/p:clrMap")?.attrs);
    const fonts = child(elements, "a:fontScheme");
    this.fonts = {
      major: child(fonts, "a:majorFont/a:latin")?.attrs.typeface ?? "Calibri Light",
      minor: child(fonts, "a:minorFont/a:latin")?.attrs.typeface ?? "Calibri",
    };
  }

  /** A colour element's colour (srgbClr, schemeClr, sysClr, prstClr), with lumMod/lumOff applied. */
  color(holder: XmlElement | undefined): string | undefined {
    const c = holder?.children.find((x) =>
      /^a:(srgbClr|schemeClr|sysClr|prstClr|scrgbClr)$/.test(x.name),
    );
    if (!c) return undefined;
    let hex =
      c.name === "a:srgbClr"
        ? `#${c.attrs.val}`
        : c.name === "a:schemeClr"
          ? this.scheme.get(this.map[c.attrs.val!] ?? c.attrs.val!)
          : c.name === "a:sysClr"
            ? `#${c.attrs.lastClr ?? (c.attrs.val === "window" ? "ffffff" : "000000")}`
            : c.name === "a:prstClr"
              ? c.attrs.val === "white"
                ? "#ffffff"
                : "#000000"
              : undefined;
    if (!hex) return undefined;
    const mod = Number(child(c, "a:lumMod")?.attrs.val ?? 100000) / 100000;
    const off = Number(child(c, "a:lumOff")?.attrs.val ?? 0) / 100000;
    if (mod !== 1 || off !== 0) hex = adjustLuminance(hex, mod, off);
    return hex.toLowerCase();
  }

  /** A shape's or background's fill: solid, gradient or picture; undefined for none. */
  fill(props: XmlElement, pictureOf: (rid: string) => string | undefined): Fill | undefined {
    const solid = child(props, "a:solidFill");
    if (solid) {
      const color = this.color(solid);
      return color ? { kind: "color", color } : undefined;
    }
    const grad = child(props, "a:gradFill");
    if (grad) {
      const stops = children(child(grad, "a:gsLst"), "a:gs")
        .map((g) => ({ at: Number(g.attrs.pos ?? 0) / 100000, color: this.color(g) ?? "#000000" }))
        .sort((a, b) => a.at - b.at);
      // PowerPoint's 0° runs left to right, CSS's 90°
      const angle = Number(child(grad, "a:lin")?.attrs.ang ?? 0) / 60000 + 90;
      return stops.length ? { kind: "gradient", angle, stops } : undefined;
    }
    const blip = child(props, "a:blipFill/a:blip");
    if (blip) {
      const file = pictureOf(blip.attrs["r:embed"] ?? "");
      return file ? { kind: "image", file } : undefined;
    }
    return undefined;
  }

  /** A solid fill's alpha (0–1), or a gradient's first colour's. */
  alpha(props: XmlElement) {
    const c =
      child(props, "a:solidFill")?.children[0] ??
      child(child(child(props, "a:gradFill"), "a:gsLst"), "a:gs")?.children[0];
    return Number(child(c, "a:alpha")?.attrs.val ?? 100000) / 100000;
  }

  /** The placeholder a slide's shape fills, in a layout or master: by index, else by type. */
  private placeholder(doc: XmlElement | undefined, ph: XmlElement) {
    const shapes = descendants(child(doc?.children[0], "p:cSld/p:spTree"), "p:sp");
    const phOf = (s: XmlElement) => child(s, "p:nvSpPr/p:nvPr/p:ph");
    const type = ph.attrs.type ?? "body";
    const general = (t: string) =>
      t === "ctrTitle" ? "title" : t === "subTitle" || t === "obj" ? "body" : t;
    return (
      (ph.attrs.idx &&
        shapes.find(
          (s) => phOf(s)?.attrs.idx === ph.attrs.idx && (phOf(s)?.attrs.type ?? "body") !== "title",
        )) ||
      shapes.find((s) => (phOf(s)?.attrs.type ?? "body") === type) ||
      shapes.find((s) => general(phOf(s)?.attrs.type ?? "body") === general(type))
    );
  }

  /** Where a shape is, in slide EMU: its own xfrm, else its placeholder's in the layout, else the master's. */
  xfrm(
    shape: XmlElement,
    ph: XmlElement | undefined,
    layout: XmlElement | undefined,
    master: XmlElement | undefined,
    place: Place,
  ) {
    const read = (s: XmlElement | undefined) => {
      const xf = child(s, "p:spPr/a:xfrm") ?? child(s, "p:xfrm");
      const off = child(xf, "a:off")?.attrs;
      const ext = child(xf, "a:ext")?.attrs;
      return off && ext
        ? ([Number(off.x), Number(off.y), Number(ext.cx), Number(ext.cy)] as const)
        : undefined;
    };
    const own = read(shape);
    if (own) return place(...own);
    if (!ph) return undefined;
    const inherited = read(this.placeholder(layout, ph)) ?? read(this.placeholder(master, ph));
    return inherited && identity(...inherited);
  }

  /** The text of a shape, and how it looks, with what its placeholder and the master give it. */
  text(
    shape: XmlElement,
    ph: XmlElement | undefined,
    layout: XmlElement | undefined,
    master: XmlElement | undefined,
  ): TextLook {
    const body = child(shape, "p:txBody");
    const type = ph?.attrs.type ?? (ph ? "body" : undefined);
    const fromLayout = ph && this.placeholder(layout, ph);
    const fromMaster = ph && this.placeholder(master, ph);
    const styles = child(this.master, "p:sldMaster/p:txStyles");
    const masterStyle =
      type === "title" || type === "ctrTitle"
        ? child(styles, "p:titleStyle")
        : type
          ? child(styles, "p:bodyStyle")
          : child(styles, "p:otherStyle");

    // level 1's properties, nearest first: the shape's list style, its layout's and master's placeholder, the master's text style
    const levels = (lvl: number) =>
      [
        child(body, "a:lstStyle"),
        child(fromLayout, "p:txBody/a:lstStyle"),
        child(fromMaster, "p:txBody/a:lstStyle"),
        masterStyle,
      ]
        .map((s) => child(s, `a:lvl${lvl}pPr`))
        .filter((x): x is XmlElement => Boolean(x));
    const bodyPr = [
      child(body, "a:bodyPr"),
      child(fromLayout, "p:txBody/a:bodyPr"),
      child(fromMaster, "p:txBody/a:bodyPr"),
    ];
    const bodyAttr = (name: string) =>
      bodyPr.find((b) => b?.attrs[name] !== undefined)?.attrs[name];

    const lines: string[] = [];
    let first: XmlElement | undefined;
    let firstLevel = 1;
    for (const p of children(body, "a:p")) {
      const pPr = child(p, "a:pPr");
      const lvl = Number(pPr?.attrs.lvl ?? 0) + 1;
      // a paragraph's lines (a:br breaks one without starting another)
      const own = [""];
      for (const r of p.children) {
        if (r.name === "a:r" || r.name === "a:fld") {
          own[own.length - 1] += child(r, "a:t")?.text ?? "";
          if (!first && (child(r, "a:t")?.text ?? "").trim()) {
            first = r;
            firstLevel = lvl;
          }
        } else if (r.name === "a:br") own.push("");
      }
      // a bullet, on its first line: the paragraph's own, else its level's (none on titles); "buNone" turns it off
      const marker = [pPr, ...levels(lvl)].find(
        (b) => child(b, "a:buNone") || child(b, "a:buChar") || child(b, "a:buAutoNum"),
      );
      if (own.join("").trim() && marker && !child(marker, "a:buNone")) own[0] = `• ${own[0]}`;
      lines.push(...own);
    }
    // blank paragraphs at either end take room, not meaning
    while (lines.length && !lines[0]!.trim()) lines.shift();
    while (lines.length && !lines.at(-1)!.trim()) lines.pop();

    // with no words, the empty line's own look (a template's emptied example box)
    const empty = first ? undefined : child(children(body, "a:p")[0], "a:endParaRPr");
    const runProps = [
      child(first, "a:rPr"),
      empty,
      ...levels(firstLevel).map((l) => child(l, "a:defRPr")),
    ].filter((x): x is XmlElement => Boolean(x));
    const prop = (name: string) => runProps.find((r) => r.attrs[name] !== undefined)?.attrs[name];
    const color =
      runProps.map((r) => this.color(child(r, "a:solidFill"))).find(Boolean) ??
      this.scheme.get(this.map.tx1 ?? "dk1") ??
      "#000000";
    const typeface = runProps.map((r) => child(r, "a:latin")?.attrs.typeface).find(Boolean);
    const font =
      typeface === "+mj-lt"
        ? this.fonts.major
        : !typeface || typeface === "+mn-lt"
          ? type === "title" || type === "ctrTitle"
            ? this.fonts.major
            : this.fonts.minor
          : typeface;
    const algn = [child(children(body, "a:p")[0], "a:pPr"), ...levels(firstLevel)].find(
      (p) => p?.attrs.algn,
    )?.attrs.algn;
    const anchor = bodyAttr("anchor");
    const inset = (name: string, fallback: number) => this.px(Number(bodyAttr(name) ?? fallback));
    return {
      lines,
      align: algn === "ctr" ? "center" : algn === "r" ? "right" : "left",
      valign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top",
      // hundredths of a point; a point is 12 700 EMU
      size: this.px((Number(prop("sz") ?? 1800) / 100) * 12700),
      color,
      font: `"${font}", sans-serif`,
      bold: prop("b") === "1",
      italic: prop("i") === "1",
      // a shadow or an outline on the text itself (not the box's)
      shadow: runProps.some((r) => child(r, "a:effectLst/a:outerShdw")),
      outline: runProps.some((r) => {
        const ln = child(r, "a:ln");
        return Boolean(ln && !child(ln, "a:noFill"));
      }),
      // the default insets are 0.1" left and right, 0.05" top and bottom; as fractions of the stage
      margins: {
        left: inset("lIns", 91440) / STAGE_W,
        right: inset("rIns", 91440) / STAGE_W,
        top: inset("tIns", 45720) / STAGE_H,
        bottom: inset("bIns", 45720) / STAGE_H,
      },
    };
  }

  /** A slide's transition in, and its automatic advance. */
  transition(t: XmlElement | undefined): { transition?: Transition; advanceMs?: number } {
    if (!t) return {};
    const advanceMs = t.attrs.advTm ? Number(t.attrs.advTm) : undefined;
    const dur = t.attrs["p14:dur"] ?? t.attrs.dur;
    const durationMs = dur
      ? Number(dur)
      : t.attrs.spd === "fast"
        ? 300
        : t.attrs.spd === "slow"
          ? 1000
          : 500;
    const effect = t.children.find(
      (c) => c.name.startsWith("p:") && c.name !== "p:sndAc" && c.name !== "p:extLst",
    );
    const dir =
      ({ l: "left", r: "right", u: "up", d: "down" } as Record<string, string>)[
        effect?.attrs.dir ?? ""
      ] ?? "left";
    const kind = !effect
      ? undefined
      : effect.name === "p:fade" || effect.name === "p:dissolve"
        ? "blend"
        : effect.name === "p:push"
          ? "push"
          : effect.name === "p:cover"
            ? "cover"
            : effect.name === "p:pull"
              ? "reveal"
              : effect.name === "p:wipe"
                ? "wipe"
                : effect.name === "p:circle" || effect.name === "p:zoom"
                  ? "iris"
                  : effect.name === "p:cut"
                    ? "none"
                    : "blend";
    const transition: Transition | undefined = kind
      ? {
          kind,
          direction: kind === "iris" ? "out" : kind === "blend" || kind === "none" ? "" : dir,
          durationMs,
        }
      : undefined;
    return { ...(transition ? { transition } : {}), ...(advanceMs ? { advanceMs } : {}) };
  }
}

/** PowerPoint's lumMod/lumOff: scales and offsets the colour's HSL lightness. */
function adjustLuminance(hex: string, mod: number, off: number) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  let h = 0,
    s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  const l2 = Math.min(1, Math.max(0, l * mod + off));
  const hue = (p: number, q: number, t: number) => {
    t = (t + 1) % 1;
    return t < 1 / 6
      ? p + (q - p) * 6 * t
      : t < 1 / 2
        ? q
        : t < 2 / 3
          ? p + (q - p) * (2 / 3 - t) * 6
          : p;
  };
  const q = l2 < 0.5 ? l2 * (1 + s) : l2 + s - l2 * s;
  const p = 2 * l2 - q;
  const rgb = s === 0 ? [l2, l2, l2] : [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)];
  return `#${rgb
    .map((x) =>
      Math.round(x * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
