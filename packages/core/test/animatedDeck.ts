// A PowerPoint deck with click animations, for the browser tests of slideshows
// LibreOffice plays on the output (tools/e2e/web.mjs imports this file as it
// is): the app writes the slides, and the animations are added as PowerPoint
// writes them (a slide's p:timing, its main sequence of click groups).
//   1. "Points": three bullets, each flying in on its click (3 clicks)
//   2. "A box": a box fading in on a click (1 click), its heading floating
//      from the slide's start till the next click, as templates do (no click
//      of its own in PowerPoint)
//   3. "The end": nothing to click
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { BUILT_IN_TEMPLATES, templateSlide, writePptx } from "../src/index.ts";

let id = 100;
const target = (shape: number, paragraph?: number) =>
  `<p:tgtEl><p:spTgt spid="${shape}">${paragraph === undefined ? "" : `<p:txEl><p:pRg st="${paragraph}" end="${paragraph}"/></p:txEl>`}</p:spTgt></p:tgtEl>`;
const show = (shape: number, paragraph?: number) =>
  `<p:set><p:cBhvr><p:cTn id="${id++}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${target(shape, paragraph)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
const move = (shape: number, attr: string, from: string, paragraph?: number) =>
  `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${id++}" dur="500" fill="hold"/>${target(shape, paragraph)}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${from}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="#${attr}"/></p:val></p:tav></p:tavLst></p:anim>`;
const fade = (shape: number) =>
  `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${id++}" dur="500"/>${target(shape)}</p:cBhvr></p:animEffect>`;
/** One click and the effect it starts. */
const click = (attrs: string, effect: string) =>
  `<p:par><p:cTn id="${id++}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${id++}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${id++}" ${attrs} fill="hold" nodeType="clickEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effect}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
/** Begun with the slide, not by a click: an endless float, up and back, till the next click. */
const float = (shape: number) =>
  `<p:par><p:cTn id="${id++}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst><p:par><p:cTn id="${id++}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${id++}" presetID="42" presetClass="path" presetSubtype="0" repeatCount="indefinite" autoRev="1" fill="hold" nodeType="withEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:endCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:endCondLst><p:childTnLst><p:animMotion origin="layout" path="M 0 0 L 0 0.01 E" pathEditMode="relative" ptsTypes="AA"><p:cBhvr><p:cTn id="${id++}" dur="1500" fill="hold"/>${target(shape)}<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
const timing = (clicks: string[], builds: string) =>
  `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks.join("")}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst><p:bldLst>${builds}</p:bldLst></p:timing>`;

export function animatedDeck(): Uint8Array {
  const t = BUILT_IN_TEMPLATES[2]!;
  const slides = [
    templateSlide(t, "point", ["Points"], ["First point", "Second point", "Third point"]),
    templateSlide(t, "point", ["A box"], [""]),
    templateSlide(t, "point", ["The end"], ["Thank you"]),
  ];
  const zip = unzipSync(
    writePptx({ id: "animated", title: "Animated", looping: false, slides }, () => undefined, t),
  );
  const edit = (n: number, f: (xml: string) => string) =>
    (zip[`ppt/slides/slide${n}.xml`] = strToU8(f(strFromU8(zip[`ppt/slides/slide${n}.xml`]!))));
  const after = (xml: string, extra: string) =>
    xml.replace("</p:clrMapOvr>", `</p:clrMapOvr>${extra}`);
  // the text box is shape 3 (the app writes the heading as 2)
  edit(1, (x) =>
    after(
      x,
      timing(
        [0, 1, 2].map((p) =>
          click(
            'presetID="2" presetClass="entr" presetSubtype="4" grpId="0"',
            show(3, p) + move(3, "ppt_x", "#ppt_x", p) + move(3, "ppt_y", "1+#ppt_h/2", p),
          ),
        ),
        '<p:bldP spid="3" grpId="0" build="p"/>',
      ),
    ),
  );
  const box = `<p:sp><p:nvSpPr><p:cNvPr id="4" name="Box"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="4000000" y="2800000"/><a:ext cx="4000000" cy="2000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="2E7DD7"/></a:solidFill></p:spPr></p:sp>`;
  edit(2, (x) =>
    after(
      x.replace("</p:spTree>", `${box}</p:spTree>`),
      timing(
        [float(2), click('presetID="10" presetClass="entr" grpId="0"', show(4) + fade(4))],
        '<p:bldP spid="4" grpId="0" animBg="1"/>',
      ),
    ),
  );
  edit(3, (x) => after(x, '<p:transition spd="med"><p:fade/></p:transition>'));
  return zipSync(zip);
}
