// A PowerPoint file as LibreOffice's slideshow should play it on the output
// (web output/Slideshow.tsx): the clicks PowerPoint takes, no more.
//
// A slide's animations are a main sequence of groups, each begun by a click,
// but the first can begin with the slide itself (evt="onBegin": PowerPoint's
// "With Previous" or "After Previous" on the first effect). In PowerPoint a
// click never waits on that group. LibreOffice keeps it in the sequence, so a
// click while it plays only hurries it to its end, and an effect in it that
// repeats until the next click (an endless "float" on a picture) takes a
// click of its own, with nothing to see. Templates are full of these: Slide 26
// took 27 clicks for 19 slides in LibreOffice, 18 in PowerPoint.
//
// The copy played has each slide's automatic group beside its main sequence,
// begun with the slide as before: it plays the same, and the main sequence
// holds only what clicks begin. The file kept and edited is not changed.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

/** The `<p:par>` element that starts at `at`, to its own close (they nest). */
function parAt(xml: string, at: number): string {
  let depth = 0;
  for (let i = at; ; ) {
    const open = xml.indexOf("<p:par>", i),
      close = xml.indexOf("</p:par>", i);
    if (close < 0) return xml.slice(at);
    if (open >= 0 && open < close) {
      depth++;
      i = open + 7;
    } else {
      depth--;
      i = close + 8;
      if (depth === 0) return xml.slice(at, i);
    }
  }
}

/** A slide's XML with its automatic group of animations beside its main sequence, not in it; unchanged without one. */
export function liftAutomatic(xml: string): string {
  const seq = /nodeType="mainSeq"><p:childTnLst>/.exec(xml);
  if (!seq) return xml;
  const at = seq.index + seq[0].length;
  if (!xml.startsWith("<p:par>", at)) return xml;
  const group = parAt(xml, at);
  // its start: "indefinite" (a click) or the slide's begin; the group's own, the first in it
  const start = /^<p:par><p:cTn [^>]*><p:stCondLst>(.*?)<\/p:stCondLst>/.exec(group);
  if (!start || !start[1]!.includes('evt="onBegin"')) return xml;
  const begun = group.replace(
    `<p:stCondLst>${start[1]}</p:stCondLst>`,
    '<p:stCondLst><p:cond delay="0"/></p:stCondLst>',
  );
  const without = xml.slice(0, at) + xml.slice(at + group.length);
  const end = without.indexOf("</p:seq>", at) + "</p:seq>".length;
  return without.slice(0, end) + begun + without.slice(end);
}

/** The file for LibreOffice's slideshow: every slide's automatic animations out of its clicks. */
export function forSlideshow(pptx: Uint8Array): Uint8Array {
  const zip = unzipSync(pptx);
  let changed = false;
  for (const name of Object.keys(zip)) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(name)) continue;
    const xml = strFromU8(zip[name]!);
    const lifted = liftAutomatic(xml);
    if (lifted === xml) continue;
    zip[name] = strToU8(lifted);
    changed = true;
  }
  if (!changed) return pptx;
  // the pictures as they are (stored): packing them again would only take time
  const out: Zippable = {};
  for (const [name, bytes] of Object.entries(zip))
    out[name] = /\.(xml|rels)$/.test(name) ? bytes : [bytes, { level: 0 }];
  return zipSync(out);
}

/** What LibreOffice's slideshow steps through on a slide it shows: its clicks (its automatic animations lifted), and how long its transition in plays. */
export interface SlideSteps {
  clicks: number;
  transitionMs: number;
}

/** A slide's clicks: the groups of its main sequence a click begins. */
function clicksOf(xml: string): number {
  const seq = /nodeType="mainSeq"><p:childTnLst>/.exec(xml);
  if (!seq) return 0;
  let clicks = 0;
  for (let at = seq.index + seq[0].length; xml.startsWith("<p:par>", at); ) {
    const group = parAt(xml, at);
    if (
      /^<p:par><p:cTn [^>]*><p:stCondLst>[\s\S]*?<\/p:stCondLst>/
        .exec(group)?.[0]
        .includes('delay="indefinite"')
    )
      clicks++;
    at += group.length;
  }
  return clicks;
}

/** How long a slide's transition in plays, as the reader reads it (core/pptx.ts): the longest of its versions (PowerPoint 2010's, and the one for older ones). */
function transitionMsOf(xml: string): number {
  let ms = 0;
  for (const [t] of xml.matchAll(/<p:transition\b[^>]*>/g)) {
    const dur = /\b(?:p14:dur|dur)="(\d+)"/.exec(t)?.[1];
    const spd = /\bspd="(\w+)"/.exec(t)?.[1];
    ms = Math.max(ms, dur ? Number(dur) : spd === "fast" ? 300 : spd === "slow" ? 1000 : 500);
  }
  return ms;
}

/**
 * Each slide the show plays (hidden ones left out, as LibreOffice leaves them
 * out), in order: its clicks, as PowerPoint counts them, and its transition's
 * length. The output steps LibreOffice by these (web output/Slideshow.tsx):
 * once a slide's clicks have played, Next is the next slide, whatever still
 * plays on it (a click during a transition would only finish it).
 */
export function slideshowSteps(pptx: Uint8Array): SlideSteps[] {
  const zip = unzipSync(pptx);
  const text = (name: string) => (zip[name] ? strFromU8(zip[name]!) : "");
  const targets = new Map(
    [...text("ppt/_rels/presentation.xml.rels").matchAll(/<Relationship [^>]*>/g)].map(([r]) => [
      /\bId="([^"]+)"/.exec(r)?.[1],
      /\bTarget="([^"]+)"/.exec(r)?.[1],
    ]),
  );
  const steps: SlideSteps[] = [];
  for (const [, id] of text("ppt/presentation.xml").matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)) {
    const target = targets.get(id);
    if (!target) continue;
    const xml = text(target.startsWith("/") ? target.slice(1) : `ppt/${target}`);
    if (!xml || /<p:sld\b[^>]*\bshow="0"/.test(xml)) continue;
    steps.push({ clicks: clicksOf(liftAutomatic(xml)), transitionMs: transitionMsOf(xml) });
  }
  return steps;
}
