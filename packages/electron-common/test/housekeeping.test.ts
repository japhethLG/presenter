import { describe, expect, it } from "vitest";
import { companionPlan, compareVersions, passing } from "../src/housekeeping.ts";

describe("compareVersions", () => {
  it("compares numbers, not text", () => {
    expect(compareVersions("0.10.0", "0.9.2")).toBe(1);
    expect(compareVersions("0.5.0", "0.5")).toBe(0);
    expect(compareVersions("0.4.1", "0.5.0")).toBe(-1);
  });
});

describe("companionPlan", () => {
  it("installs the companion the desktop app carries where there is none, upgrades an older one, leaves one as new or newer", () => {
    expect(companionPlan(null, "0.5.0")).toBe("install");
    expect(companionPlan("0.4.1", "0.5.0")).toBe("upgrade");
    expect(companionPlan("0.5.0", "0.5.0")).toBe("keep");
    expect(companionPlan("0.6.0", "0.5.0")).toBe("keep");
  });
});

describe("passing", () => {
  it("is a copy on a disk image or moved aside by Gatekeeper, no place to run from for good", () => {
    expect(passing("/Volumes/Presenter Companion/Presenter Companion.app")).toBe(true);
    expect(passing("/private/var/folders/x/T/AppTranslocation/ABC/d/Presenter Companion.app")).toBe(
      true,
    );
    expect(passing("/Applications/Presenter Companion.app")).toBe(false);
  });
});
