import { describe, expect, it } from "vitest";
import { judge, type Machine, verdicts } from "./check.ts";
import { MODELS } from "./protocol.ts";

const model = (id: string) => MODELS.find((m) => m.id === id)!;
const none = () => undefined;
const m4: Machine = { memoryGB: 24, cpus: 10, gpu: true, native: true, speed: { wasm: 1, native: 1 } };
// a church laptop: a third of an M4's speed, 8 GB, no native runtime (the website)
const laptop: Machine = { memoryAtLeastGB: 8, cpus: 4, gpu: false, native: false, speed: { wasm: 0.33 } };
// the same laptop in the desktop app
const laptopApp: Machine = { memoryGB: 8, cpus: 4, gpu: false, native: true, speed: { wasm: 0.33, native: 0.33 } };

describe("the system check", () => {
  it("on a fast Mac in the desktop app: the 1B, natively", () => {
    const all = verdicts(MODELS, m4, none);
    const recommended = all.filter((v) => v.status === "recommended");
    expect(recommended.map((v) => [v.model.id, v.device])).toEqual([["omni-1b", "native"]]);
    expect(all.find((v) => v.model.id === "omni-300m")!.device).toBe("native");
  });

  it("in a browser on a fast Mac: the 300M recommended, the 1B in the page at the speaker's pauses", () => {
    const all = verdicts(MODELS, { ...m4, memoryGB: undefined, memoryAtLeastGB: 8, native: false }, none);
    expect(all.filter((v) => v.status === "recommended").map((v) => v.model.id)).toEqual(["omni-300m"]);
    const big = all.find((v) => v.model.id === "omni-1b")!;
    expect([big.device, big.status]).toEqual(["wasm", "works"]);
    expect(big.why).toMatch(/pauses/);
  });

  it("in a browser on a modest laptop: the 300M in the page, the 1B too slow", () => {
    const all = verdicts(MODELS, laptop, none);
    expect(all.find((v) => v.status === "recommended")?.model.id).toBeUndefined();
    const small = all.find((v) => v.model.id === "omni-300m")!;
    expect([small.device, small.status]).toEqual(["wasm", "works"]);
    expect(small.why).toMatch(/pauses/);
    expect(all.find((v) => v.model.id === "omni-1b")!).toMatchObject({ device: "wasm", status: "slow" });
    // Whisper large needs the graphics chip
    expect(all.find((v) => v.model.id === "whisper-large-v3-turbo")!.status).toBe("unavailable");
    expect(all.find((v) => v.model.id === "whisper-tiny")!.status).toBe("works");
  });

  it("the same laptop in the desktop app: the 1B natively, since it keeps up", () => {
    const all = verdicts(MODELS, laptopApp, none);
    expect(all.find((v) => v.status === "recommended")).toMatchObject({ model: { id: "omni-1b" }, device: "native" });
  });

  it("speed seen while listening counts over the estimate", () => {
    expect(judge(model("omni-300m"), "wasm", laptop, 0.9).status).toBe("slow");
    expect(judge(model("omni-300m"), "wasm", laptop, 0.2).why).toMatch(/second or two/);
  });

  it("not enough memory, and too big for a page", () => {
    expect(judge(model("omni-1b"), "native", { ...laptopApp, memoryGB: 2 }, undefined).status).toBe("memory");
    expect(judge(model("omni-1b"), "wasm", { ...laptopApp, memoryGB: 4 }, undefined).status).toBe("memory");
    // a model file past 2 GB: the desktop app's alone
    const huge = { ...model("omni-1b"), files: { "model.int8.onnx": { sha256: "", bytes: 3.2e9 } } };
    expect(judge(huge, "wasm", m4, undefined).status).toBe("unavailable");
    expect(judge(huge, "native", m4, undefined).status).not.toBe("unavailable");
  });

  it("without the check, says to run it", () => {
    expect(judge(model("omni-300m"), "wasm", { ...laptop, speed: {} }, undefined)).toMatchObject({ status: "works", why: "Run the check to see how fast." });
  });
});
