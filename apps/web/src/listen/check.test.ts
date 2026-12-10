import { describe, expect, it } from "vitest";
import { companionLacks, judge, type Machine, verdicts } from "./check.ts";
import { BOTH, CHOICES, MODELS } from "@presenter/listen";

const model = (id: string) => CHOICES.find((m) => m.id === id)!;
const none = () => undefined;
const companion = { models: MODELS.map((m) => m.id), native: true };
// an M4 with Presenter Companion running
const m4: Machine = { memoryGB: 24, cpus: 10, companion, speed: 1 };
// a church laptop: a fifth of an M4's speed, 8 GB
const laptop: Machine = { memoryGB: 8, cpus: 4, companion, speed: 0.2 };
const of = (all: ReturnType<typeof verdicts>, id: string) => all.find((v) => v.model.id === id)!;

describe("the system check", () => {
  it("on a fast Mac: the 1B and Nemotron together recommended; each alone works", () => {
    const all = verdicts(CHOICES, m4, none);
    expect(all.filter((v) => v.status === "recommended").map((v) => v.model.id)).toEqual(["both"]);
    for (const id of ["omni-300m", "omni-1b", "nemotron-en"])
      expect(of(all, id).status).toBe("works");
  });

  it("Nemotron's four: each judged by its own work; on a church laptop the 80 ms one falls behind where 560 ms keeps up", () => {
    const fast = verdicts(CHOICES, m4, none);
    for (const id of ["nemotron-en-1120", "nemotron-en", "nemotron-en-160", "nemotron-en-80"])
      expect(of(fast, id).status).toBe("works");
    const slow = verdicts(CHOICES, laptop, none);
    expect(of(slow, "nemotron-en").status).toBe("works");
    expect(of(slow, "nemotron-en-80").status).toBe("slow");
    // a companion before 0.20 hasn't the new ones
    expect(
      judge(model("nemotron-en-80"), {
        ...m4,
        companion: { models: ["omni-300m", "omni-1b", "nemotron-en"], native: true },
      }).why,
    ).toMatch(/Update Presenter Companion to run this model/);
  });

  it("the light ones (0.21): FastConformer and Parakeet keep up on a church laptop, never recommended; an older companion says to update", () => {
    const slow = verdicts(CHOICES, laptop, none);
    for (const id of ["fastconformer-480", "parakeet-eou-120m"]) {
      expect(of(slow, id).status).toBe("works");
      expect(model(id).group).toBe("light");
    }
    expect(
      judge(model("fastconformer-480"), {
        ...m4,
        companion: {
          models: ["omni-300m", "omni-1b", "nemotron-en", "nemotron-en-80"],
          native: true,
        },
      }).why,
    ).toMatch(/Update Presenter Companion to run this model/);
  });

  it("without the companion, nothing listens, and it says why", () => {
    for (const v of verdicts(CHOICES, { ...m4, companion: undefined }, none))
      expect(v).toMatchObject({
        status: "unavailable",
        why: expect.stringMatching(/needs Presenter Companion/),
      });
    expect(companionLacks(undefined)).toMatch(/needs Presenter Companion/);
    expect(companionLacks(companion)).toBeUndefined();
  });

  it("an older companion, or one on an Intel Mac, says so", () => {
    expect(
      judge(BOTH, { ...m4, companion: { models: ["omni-300m", "omni-1b"], native: true } }).why,
    ).toMatch(/Update Presenter Companion to run this model/);
    expect(
      judge(model("omni-300m"), { ...m4, companion: { models: [], native: true } }).why,
    ).toMatch(/Update Presenter Companion to listen/);
    expect(
      judge(model("omni-300m"), { ...m4, companion: { models: [], native: false } }).why,
    ).toMatch(/can't run speech models/);
  });

  it("a modest laptop: the 300M keeps up, the 1B at the speaker's pauses, the two together too slow", () => {
    const all = verdicts(CHOICES, laptop, none);
    expect(all.find((v) => v.status === "recommended")).toMatchObject({
      model: { id: "omni-300m" },
    });
    expect(of(all, "omni-1b").why).toMatch(/pauses/);
    expect(of(all, "both").status).toBe("slow");
  });

  it("speed seen while listening counts over the estimate; the two together, added up", () => {
    expect(judge(model("omni-300m"), laptop, 0.9).status).toBe("slow");
    expect(judge(model("omni-300m"), laptop, 0.2).why).toMatch(/second or two/);
    const seen = (id: string) => ({ "omni-1b": 0.3, "nemotron-en": 0.5 })[id];
    expect(of(verdicts([BOTH], m4, seen), "both")).toMatchObject({ status: "slow", cost: 0.8 });
    // one of the two not seen yet: the estimate
    expect(
      of(
        verdicts([BOTH], m4, (id) => (id === "omni-1b" ? 0.3 : undefined)),
        "both",
      ).cost,
    ).toBeCloseTo(BOTH.m4.perSecond, 5);
  });

  it("not enough memory", () => {
    expect(judge(model("omni-1b"), { ...laptop, memoryGB: 2 }).status).toBe("memory");
    expect(judge(BOTH, { ...laptop, memoryGB: 4 }).status).toBe("memory");
    expect(judge(model("omni-300m"), { ...laptop, memoryGB: 4 }).status).not.toBe("memory");
  });

  it("without the check, says to run it", () => {
    expect(judge(model("omni-300m"), { ...laptop, speed: undefined })).toMatchObject({
      status: "works",
      why: "Run the check to see how fast.",
    });
  });
});
