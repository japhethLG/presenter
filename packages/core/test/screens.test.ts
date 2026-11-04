import { describe, expect, it } from "vitest";
import {
  placeWindow,
  realScreens,
  screenKey,
  SLIDESHOW_SCREEN,
  type ScreenInfo,
} from "../src/index.ts";

const laptop: ScreenInfo = {
  label: "Built-in Retina Display",
  left: 0,
  top: 0,
  width: 1512,
  height: 982,
  primary: true,
};
const projector: ScreenInfo = {
  label: "EPSON PJ",
  left: 1512,
  top: 0,
  width: 1920,
  height: 1080,
  primary: false,
};
const stageTv: ScreenInfo = {
  label: "LG TV",
  left: 3432,
  top: 0,
  width: 1920,
  height: 1080,
  primary: false,
};

describe("placeWindow", () => {
  it("one screen: both in windows", () => {
    expect(placeWindow("output", [laptop], laptop, {})).toBeNull();
    expect(placeWindow("stage", [laptop], laptop, {})).toBeNull();
  });

  it("two screens: the output on the other one, the stage display in a window", () => {
    expect(placeWindow("output", [laptop, projector], laptop, {})).toBe(projector);
    expect(placeWindow("stage", [laptop, projector], laptop, {})).toBeNull();
  });

  it("three screens: the output and the stage display on the two the operator isn't using, left to right", () => {
    expect(placeWindow("output", [stageTv, laptop, projector], laptop, {})).toBe(projector);
    expect(placeWindow("stage", [stageTv, laptop, projector], laptop, {})).toBe(stageTv);
  });

  it("avoids the operator's screen even when it isn't the primary one", () => {
    expect(placeWindow("output", [laptop, projector], projector, {})).toBe(laptop);
  });

  it("follows a saved choice, found again after the screen moved", () => {
    const choices = { output: screenKey(stageTv), stage: screenKey(projector) };
    expect(placeWindow("output", [laptop, projector, stageTv], laptop, choices)).toBe(stageTv);
    expect(placeWindow("stage", [laptop, projector, stageTv], laptop, choices)).toBe(projector);
    const moved = { ...stageTv, left: -1920 };
    expect(placeWindow("output", [laptop, moved], laptop, choices)).toBe(moved);
  });

  it('a chosen screen that is gone falls back to automatic; "window" is always a window', () => {
    expect(placeWindow("output", [laptop, projector], laptop, { output: screenKey(stageTv) })).toBe(
      projector,
    );
    expect(placeWindow("output", [laptop, projector], laptop, { output: "window" })).toBeNull();
    // the stage display then has the projector to itself
    expect(placeWindow("stage", [laptop, projector], laptop, { output: "window" })).toBe(projector);
  });
});

describe("realScreens", () => {
  it("leaves out the screen PowerPoint's slideshow plays on, unseen", () => {
    const laptop = {
      label: "Built-in Retina Display",
      left: 0,
      top: 0,
      width: 1710,
      height: 1112,
      primary: true,
    };
    const hidden = {
      label: SLIDESHOW_SCREEN,
      left: 1710,
      top: 1112,
      width: 1920,
      height: 1200,
      primary: false,
    };
    expect(realScreens([laptop, hidden])).toEqual([laptop]);
    expect(placeWindow("output", realScreens([laptop, hidden]), laptop, {})).toBeNull();
  });
});
