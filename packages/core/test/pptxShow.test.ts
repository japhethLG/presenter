import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { forSlideshow, liftAutomatic, slideshowSteps } from "../src/index.ts";
import { animatedDeck } from "./animatedDeck.ts";
import { deck } from "./pptxDeck.ts";

const slide = (bytes: Uint8Array, n: number) =>
  strFromU8(unzipSync(bytes)[`ppt/slides/slide${n}.xml`]!);
/** The starts of a main sequence's groups, in order; and of the groups beside it. */
const groups = (xml: string) => {
  const main = /nodeType="mainSeq">([\s\S]*?)<\/p:seq>/.exec(xml)![1]!;
  const beside = xml.slice(xml.indexOf("</p:seq>"));
  const starts = (s: string) =>
    [...s.matchAll(/<p:par><p:cTn id="\d+" fill="hold"><p:stCondLst>(.*?)<\/p:stCondLst>/g)].map(
      (m) =>
        m[1]!.includes("onBegin")
          ? "with the slide"
          : m[1]!.includes("indefinite")
            ? "a click"
            : m[1],
    );
  return {
    main: starts(main).filter((s) => s !== '<p:cond delay="0"/>'),
    beside: starts(beside).slice(0, 1),
  };
};

describe("a PowerPoint file for LibreOffice's slideshow", () => {
  it("a slide's animations begun with it go beside its clicks, begun with the slide still", () => {
    const xml = slide(animatedDeck(), 2);
    expect(groups(xml)).toEqual({ main: ["with the slide", "a click"], beside: [] });
    const lifted = liftAutomatic(xml);
    expect(groups(lifted)).toEqual({ main: ["a click"], beside: ['<p:cond delay="0"/>'] });
    // the same effects, only moved: the float and the box's fade both still there
    expect(lifted.match(/presetClass="\w+"/g)!.sort()).toEqual(
      xml.match(/presetClass="\w+"/g)!.sort(),
    );
    expect(liftAutomatic(lifted)).toBe(lifted);
  });

  it("only clicks: as they are; no animations: as it is", () => {
    const deck = animatedDeck();
    expect(liftAutomatic(slide(deck, 1))).toBe(slide(deck, 1));
    expect(liftAutomatic(slide(deck, 3))).toBe(slide(deck, 3));
  });

  it("the file: only those slides changed, the rest of it as it was", () => {
    const deck = animatedDeck();
    const played = forSlideshow(deck);
    const [a, b] = [unzipSync(deck), unzipSync(played)];
    expect(Object.keys(b)).toEqual(Object.keys(a));
    expect(Object.keys(a).filter((n) => strFromU8(a[n]!) !== strFromU8(b[n]!))).toEqual([
      "ppt/slides/slide2.xml",
    ]);
    expect(forSlideshow(played)).toBe(played);
  });
});

describe("a slideshow's steps, as PowerPoint counts them", () => {
  it("each slide's clicks (not its automatic animations) and its transition's length", () => {
    expect(slideshowSteps(animatedDeck())).toEqual([
      { clicks: 3, transitionMs: 0 },
      { clicks: 1, transitionMs: 0 },
      { clicks: 0, transitionMs: 500 },
    ]);
  });

  it("hidden slides left out, as the show leaves them out", () => {
    expect(slideshowSteps(deck()).length).toBe(2);
  });
});
