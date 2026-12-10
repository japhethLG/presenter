import { forSlideshow, type SlideSteps, slideshowSteps } from "@presenter/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { OfficeReply, OfficeRequest, ShowState } from "../office/main.ts";
import { device, get, localFile } from "../shared/data/store.ts";
import { companionStatus } from "../shared/platform/companion.ts";
import type { BusMessage, LiveState } from "../shared/platform/platform.ts";
import { PowerPointShow } from "./PowerPointShow.ts";

// A PowerPoint presentation played on the output as a slideshow: by
// PowerPoint itself when the companion app can play it on this computer
// (PowerPointShow.ts), else, when the operator chose it as a stand-in, by
// LibreOffice (office.html?show): its animations, its transitions. The
// operator's Next and Previous become the slideshow's clicks (BusMessage
// show-step), and the slideshow answers where it is. A slide chosen by the
// operator (or moved on to by its timing) is played from its start.
//
// The presentation live, else the one in Live's Presentations tab while
// another tab is on the output (LiveState held: kept as it was, at its slide
// and click, to go back to), else the one likely next (showNext), is opened
// ahead, unseen, each in a layer of its own (for LibreOffice a
// frame of its own: a second slideshow in the same LibreOffice plays badly,
// clicks lost, however the first was ended). It covers the stage, and takes
// the operator's clicks, once it is at a slide's start in step with the
// operator: a presentation that became ready while one of its slides was live
// waits for the next slide, as the slideshow shows that one unbuilt where the
// app's picture shows it built. Where neither can play it (no companion,
// LibreOffice off or unable to run in Firefox and Safari, a file it can't
// open), the app's pictures stay.

/** After the slideshow starts, its first slide's own transition plays before it takes a click. */
const SETTLE_MS = 1500;

/** The slideshow in its frame: commands, one at a time, and where it is. */
class Show {
  private next = 0;
  private replies = new Map<number, (r: OfficeReply) => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private listen: (e: MessageEvent<OfficeReply>) => void;
  /** Its file and slide count, once open; where it was after the last command. */
  file?: string;
  count = 0;
  at?: ShowState;
  /** Clicks played on this slide: once its clicks (`steps`) have played, Next is the next slide; Previous at the first slide's start leaves the presentation. */
  clicks = 0;
  /** Each slide's clicks as PowerPoint counts them, and its transition's length (core/pptxShow.ts slideshowSteps). */
  steps: SlideSteps[] = [];
  readonly office: Promise<boolean>;
  /** Told of a slide the show moved to, as it happens (`moved`). */
  onMove: (slide: number) => void = () => {};

  private frame: HTMLIFrameElement;

  constructor(frame: HTMLIFrameElement) {
    this.frame = frame;
    let ready: (ok: boolean) => void = () => {};
    this.office = new Promise((resolve) => (ready = resolve));
    this.listen = (e) => {
      if (e.source !== frame.contentWindow) return;
      if (e.data.type === "office") ready(e.data.state === "ready");
      else if (e.data.type === "moved") {
        if (!this.file || e.data.state.slide < 0 || e.data.state.slide === this.at?.slide) return;
        this.at = e.data.state;
        this.clicks = 0;
        this.onMove(e.data.state.slide);
      } else if ("id" in e.data) this.replies.get(e.data.id)?.(e.data);
    };
    addEventListener("message", this.listen);
  }

  /** Its frame is gone: nothing more to hear from it. */
  dispose() {
    removeEventListener("message", this.listen);
  }

  /** A request to the frame, after those before it; resolves with where the show is then. */
  private send(
    m: DistributiveOmit<OfficeRequest, "id">,
    transfer: Transferable[] = [],
  ): Promise<ShowState> {
    const run = async () => {
      const id = ++this.next;
      const reply = new Promise<OfficeReply>((resolve) => this.replies.set(id, resolve));
      this.frame.contentWindow!.postMessage({ ...m, id }, location.origin, transfer);
      const r = await reply;
      this.replies.delete(id);
      if (r.type !== "shown")
        throw new Error(r.type === "failed" ? r.message : "LibreOffice didn't answer");
      this.at = r.state;
      return r.state;
    };
    const done = this.queue.then(run, run);
    this.queue = done.catch(() => {});
    return done;
  }

  /** Opens a presentation's file and starts its slideshow at the first slide: false if it can't. */
  async open(file: string, count: number): Promise<boolean> {
    if (!(await this.office)) return false;
    // as this computer has it (the operator keeps every file the library names): the output never fetches
    // one to keep, which would outlast its record if the operator replaced or deleted it meanwhile
    const record = await get("media", file);
    const blob = record && (await localFile(record.hash));
    if (!blob) return false;
    // the copy played clicks as PowerPoint does (core/pptxShow.ts); the library's file stays as it is
    const played = forSlideshow(new Uint8Array(await blob.arrayBuffer()));
    const steps = slideshowSteps(played);
    const bytes =
      played.byteLength === played.buffer.byteLength
        ? (played.buffer as ArrayBuffer)
        : played.slice().buffer;
    const s = await this.send({ type: "show", name: file.split("/").pop()!, bytes }, [bytes]);
    // the slides it shows must be the presentation's, one for one
    if (s.count !== count || steps.length !== count) return false;
    this.steps = steps;
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    this.at = await this.send({ type: "step", action: "state" });
    Object.assign(this, { file, count, clicks: 0 });
    return true;
  }

  /** The operator's slide, from its start: the next one with its transition, any other at once. */
  async goTo(index: number) {
    if (this.at?.slide === index) return;
    await this.send(
      this.at && index === this.at.slide + 1
        ? { type: "step", action: "nextSlide" }
        : { type: "step", action: "slide", index },
    );
    this.clicks = 0;
  }

  /**
   * The operator's Next or Previous: a click, or past the presentation's end
   * or start. Once a slide's clicks have played, Next is the next slide, as in
   * PowerPoint: LibreOffice would spend it on whatever still plays (a
   * transition, the slide's own animations, an effect repeating till the next
   * click). A click still to come waits for the slide's transition, which it
   * would only finish.
   */
  async click(action: "next" | "prev"): Promise<{ index?: number; past?: "end" | "start" }> {
    const was = await this.send({ type: "step", action: "state" });
    const step = this.steps[was.slide];
    if (action === "next" && step && this.clicks >= step.clicks) {
      if (was.slide === this.count - 1) return { past: "end" };
      const now = await this.send({ type: "step", action: "nextSlide" });
      this.clicks = 0;
      return { index: now.slide };
    }
    if (action === "prev" && was.slide === 0 && this.clicks <= 0) return { past: "start" };
    if (action === "next" && step && was.since < step.transitionMs + 100)
      await new Promise((r) => setTimeout(r, step.transitionMs + 100 - was.since));
    let now = await this.send({ type: "step", action });
    // a click on the last slide while its last animation still played: back from LibreOffice's end of the show, built
    if (now.ended) {
      now = await this.send({ type: "step", action: "prev" });
      return { past: "end" };
    }
    // back onto the slide before: it shows built, its clicks played
    this.clicks =
      now.slide !== was.slide
        ? action === "next"
          ? 0
          : (this.steps[now.slide]?.clicks ?? 0)
        : Math.max(0, this.clicks + (action === "next" ? 1 : -1));
    return { index: now.slide };
  }
}
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** What plays a presentation on the output: LibreOffice in a frame (Show), or PowerPoint through the companion (PowerPointShow.ts). */
interface Player {
  file?: string;
  /** Clicks played on its slide. */
  clicks: number;
  onMove: (slide: number) => void;
  open(file: string, count: number): Promise<boolean>;
  goTo(index: number): Promise<void>;
  click(action: "next" | "prev"): Promise<{ index?: number; past?: "end" | "start" }>;
  dispose(): void;
}
type Engine = "powerpoint" | "libreoffice";

/** PowerPoint when the companion can play its slideshows here; else LibreOffice, when the operator chose it as a stand-in. */
async function engine(): Promise<Engine | null> {
  if ((await companionStatus())?.slideshows) return "powerpoint";
  return device().libreOfficeSlideshows ? "libreoffice" : null;
}

/** The slideshow's layer: over the stage, under the alerts; takes no clicks; faded in while it covers the stage. */
const SLIDESHOW =
  "pointer-events-none absolute inset-0 z-5 h-full w-full opacity-0 [border:0] [transition:opacity_0.4s_ease-in-out] data-[state=covering]:opacity-100";

/**
 * The output's slideshow: its layer (a LibreOffice frame, or the canvas
 * PowerPoint's pictures are drawn on; kept once a presentation has asked for
 * it), whether it covers the stage now, and the operator's clicks for it.
 */
export function useSlideshow(
  state: LiveState,
  bus: BroadcastChannel,
): { frame: ReactNode; covering: boolean; click(file: string, action: "next" | "prev"): void } {
  const target = state.show ?? state.held ?? state.showNext;
  const element = useRef<HTMLIFrameElement & HTMLCanvasElement>(null);
  const show = useRef<Player | null>(null);
  /** The file open and in step: covering the stage when live. */
  const [ready, setReady] = useState<string | null>(null);
  const [inStep, setInStep] = useState(false);
  const failed = useRef(new Set<string>());
  const live = useRef(state.show);
  live.current = state.show;

  const report = (file: string, ready: boolean) =>
    bus.postMessage({ type: "show", file, ready } satisfies BusMessage);

  // the presentation wanted (one at a time; the live one first): which engine plays it, in a layer of its own
  const want =
    target && !failed.current.has(target.file) ? `${target.file}\n${target.count}` : null;
  const [layer, setLayer] = useState<{
    engine: Engine;
    file: string;
    count: number;
    key: number;
  } | null>(null);
  /** The layer's file and engine: kept when wanted again, while that engine is still the one (the companion may have started or stopped meanwhile). */
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!want) return;
    const [file, count] = want.split("\n") as [string, string];
    let stale = false;
    void engine().then((e) => {
      if (stale || opened.current === `${e}\n${file}`) return;
      opened.current = `${e}\n${file}`;
      setReady(null);
      if (!e) {
        setLayer(null);
        return report(file, false);
      }
      setLayer((l) => ({ engine: e, file, count: Number(count), key: (l?.key ?? 0) + 1 }));
    });
    return () => {
      stale = true;
    };
    // asked again as it goes live or comes off
  }, [want, Boolean(state.show)]); // eslint-disable-line react-hooks/exhaustive-deps

  // its layer there: the presentation opened in it, unseen
  useEffect(() => {
    if (!layer || !element.current) return;
    const { file, count } = layer;
    const s: Player =
      layer.engine === "powerpoint"
        ? new PowerPointShow(element.current)
        : new Show(element.current);
    show.current = s;
    let stale = false;
    void s
      .open(file, count)
      .catch((e: Error) => {
        console.warn(
          `${layer.engine === "powerpoint" ? "PowerPoint" : "LibreOffice"} can't play ${file}:`,
          e.message,
        );
        return false;
      })
      .then((ok) => {
        if (stale) return;
        if (!ok) {
          failed.current.add(file);
          return report(file, false);
        }
        // live already (on a picture of one of its slides): in step from the next slide on
        setInStep(live.current?.file !== file);
        setReady(file);
      });
    return () => {
      stale = true;
      s.dispose();
    };
  }, [layer]); // eslint-disable-line react-hooks/exhaustive-deps

  // the operator's slide: played from its start, and in step from then on
  const liveFile = state.show?.file,
    liveIndex = state.show?.index;
  const lastLive = useRef<string | null>(null);
  useEffect(() => {
    const s = show.current;
    if (!s || !ready || liveFile !== ready || liveIndex === undefined) {
      lastLive.current = null;
      return;
    }
    const key = `${liveFile}\n${liveIndex}`;
    if (lastLive.current === key) return;
    const first = lastLive.current === null;
    lastLive.current = key;
    void s.goTo(liveIndex).then(
      () => !first && setInStep(true),
      (e: Error) => {
        console.warn(`The slideshow can't go to slide ${liveIndex + 1}:`, e.message);
        setInStep(false);
      },
    );
  }, [ready, liveFile, liveIndex]);

  // ready for the operator's clicks once in step: till then its Next moves through the pictures
  useEffect(() => {
    if (ready && inStep) report(ready, true);
  }, [ready, inStep]); // eslint-disable-line react-hooks/exhaustive-deps

  // gone: the operator steps through the pictures again
  useEffect(() => {
    const bye = () => ready && report(ready, false);
    addEventListener("pagehide", bye);
    return () => removeEventListener("pagehide", bye);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // a slide the show moved to after a click's answer: the operator follows
  if (show.current)
    show.current.onMove = (slide) => {
      if (!ready || show.current?.file !== ready) return;
      const key = `${ready}\n${slide}`;
      if (lastLive.current === key) return;
      lastLive.current = key;
      setInStep(true);
      bus.postMessage({
        type: "show",
        file: ready,
        ready: true,
        index: slide,
        click: 0,
      } satisfies BusMessage);
    };

  const click = (file: string, action: "next" | "prev") => {
    const s = show.current;
    if (!s || ready !== file) {
      console.warn(`The slideshow isn't playing ${file} (${ready ?? "nothing"})`);
      return report(file, false);
    }
    void s.click(action).then(
      ({ index, past }) => {
        // a slide LibreOffice moved on to (or back to) itself: in step from here
        if (index !== undefined && lastLive.current !== `${file}\n${index}`) setInStep(true);
        if (index !== undefined) lastLive.current = `${file}\n${index}`;
        bus.postMessage({
          type: "show",
          file,
          ready: true,
          index,
          past,
          click: s.clicks,
        } satisfies BusMessage);
      },
      (e: Error) => {
        console.warn(`The slideshow can't take the click (${action}):`, e.message);
        return report(file, false);
      },
    );
  };

  const covering = Boolean(ready && ready === liveFile && inStep && state.mode === "normal");
  return {
    covering,
    click,
    frame: !layer ? null : layer.engine === "powerpoint" ? (
      <canvas
        key={layer.key}
        ref={element}
        width={1920}
        height={1080}
        data-slot="slideshow"
        data-ready={ready ? "" : undefined}
        data-state={covering ? "covering" : undefined}
        className={SLIDESHOW}
        data-file={ready ?? undefined}
        aria-label="PowerPoint slideshow"
        aria-hidden={!covering}
      />
    ) : (
      <iframe
        key={layer.key}
        ref={element}
        data-slot="slideshow"
        data-ready={ready ? "" : undefined}
        data-state={covering ? "covering" : undefined}
        className={SLIDESHOW}
        data-file={ready ?? undefined}
        src="office.html?show"
        title="LibreOffice slideshow"
        tabIndex={-1}
        aria-hidden={!covering}
      />
    ),
  };
}
