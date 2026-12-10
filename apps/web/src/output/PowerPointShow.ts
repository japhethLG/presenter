import { type SlideSteps, slideshowSteps } from "@presenter/core";
import { get, localFile } from "../shared/data/store.ts";
import { CompanionConnection, type CompanionResult } from "../shared/platform/companion.ts";

// A PowerPoint presentation played by PowerPoint itself, through the companion
// (Presenter Companion on this computer, apps/companion/companion.js): it opens the
// file, runs its slideshow in a window of its own, steps it a click at a
// time, and sends that window's pictures, which this draws on a canvas over
// the stage. Everything the presentation does, PowerPoint does: Morph, 3D
// transitions, videos, its own fonts.
//
// It steps as output/Slideshow.tsx's LibreOffice show does (the same calls):
// the operator's Next is PowerPoint's next click; once a slide's clicks have
// played (core/pptxShow.ts slideshowSteps), Next on the last slide goes on to
// the next item. A slide chosen by the operator plays from its start. On
// Windows PowerPoint goes to it in the same show; on a Mac it can't, so the
// show starts again from it (and can't go back before it: Previous there
// starts it again from the slide before).

/** The presentation's bytes, as this computer has it (the operator keeps every file the library names). */
export async function localBytes(file: string): Promise<Uint8Array | undefined> {
  const record = await get("media", file);
  const blob = record && (await localFile(record.hash));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
}

export class PowerPointShow {
  private companion?: CompanionConnection;
  private doc?: string;
  /** The slide its show started from: it can't go back before it. */
  private from = 0;
  private drawing = false;
  private disposed = false;
  /** Its file and slide count, once open; where it is (its slide, from 0). */
  file?: string;
  count = 0;
  at?: { slide: number };
  /** Clicks played on this slide, against its own (`steps`). */
  clicks = 0;
  steps: SlideSteps[] = [];
  /** PowerPoint moves on by itself only on its timings, which are off: nothing to tell. */
  onMove: (slide: number) => void = () => {};
  /**
   * The operator's slides and clicks, one at a time, each from where the one
   * before left the show: a slide chosen while a slow click still goes on
   * (PowerPoint taking its time over a transition) isn't another click.
   */
  private turn: Promise<unknown> = Promise.resolve();
  private inTurn<T>(f: () => Promise<T>): Promise<T> {
    const done = this.turn.then(f, f);
    this.turn = done.catch(() => {});
    return done;
  }

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  /** The companion connected; its pictures drawn as they come. */
  private async connect() {
    const c = await CompanionConnection.open();
    c.onPicture = (jpeg) => this.draw(jpeg);
    this.companion = c;
    if (this.disposed) c.close();
  }

  /** A picture of PowerPoint's slideshow, drawn; one still being drawn: this one passed over. */
  private draw(jpeg: Uint8Array) {
    if (this.drawing) return;
    this.drawing = true;
    void createImageBitmap(new Blob([jpeg as BlobPart], { type: "image/jpeg" }))
      .then((picture) => {
        this.canvas
          .getContext("2d")
          ?.drawImage(picture, 0, 0, this.canvas.width, this.canvas.height);
        picture.close();
      })
      .catch(() => {})
      .finally(() => (this.drawing = false));
  }

  private send(m: Record<string, unknown>, bytes?: Uint8Array) {
    return this.companion!.send(m, bytes);
  }

  /** Where the show is now, as the companion says (its slide from 1). */
  private async state(r?: CompanionResult) {
    const result = r?.slide ? r : await this.send({ cmd: "state", doc: this.doc });
    this.at = { slide: Math.max(0, (result?.slide ?? 1) - 1) };
    return this.at;
  }

  /** Opens a presentation's file in PowerPoint and starts its slideshow at the first slide: false if it can't. */
  async open(file: string, count: number): Promise<boolean> {
    const bytes = await localBytes(file);
    if (!bytes) return false;
    const steps = slideshowSteps(bytes);
    // the slides it shows must be the presentation's, one for one
    if (steps.length !== count) {
      console.warn(`PowerPoint would show ${steps.length} slides of ${file}, the app has ${count}`);
      return false;
    }
    await this.connect();
    this.doc = (await this.send({ cmd: "open", name: file.split("/").pop() }, bytes)).doc;
    await this.startAt(0);
    Object.assign(this, { file, count, steps });
    return true;
  }

  /** Its show (again) from a slide (from 0), at its start. */
  private async startAt(index: number) {
    this.clicks = 0;
    const r = await this.send({ cmd: "show", doc: this.doc, from: index + 1 });
    // where PowerPoint goes to a slide in the same show (Windows), Previous goes back past it as in PowerPoint
    this.from = r.seek ? 0 : index;
    await this.state(r);
  }

  /** The operator's slide, from its start: the next one by a click when its clicks are played, any other by starting there. */
  goTo(index: number) {
    return this.inTurn(() => this.goToNow(index));
  }
  private async goToNow(index: number) {
    if (this.at?.slide === index) return;
    if (
      this.at &&
      index === this.at.slide + 1 &&
      this.clicks >= (this.steps[this.at.slide]?.clicks ?? 0)
    ) {
      await this.state(await this.send({ cmd: "step", doc: this.doc, action: "next" }));
      this.clicks = 0;
      return;
    }
    await this.startAt(index);
  }

  /** The operator's Next or Previous: a click, or past the presentation's end or start. */
  click(action: "next" | "prev") {
    return this.inTurn(() => this.clickNow(action));
  }
  private async clickNow(
    action: "next" | "prev",
  ): Promise<{ index?: number; past?: "end" | "start" }> {
    const was = this.at ?? (await this.state());
    const step = this.steps[was.slide];
    if (action === "next") {
      if (this.clicks >= (step?.clicks ?? 0) && was.slide === this.count - 1)
        return { past: "end" };
      const r = await this.send({ cmd: "step", doc: this.doc, action: "next" });
      // past its last click after all (one core/pptxShow.ts didn't count): back from PowerPoint's end of the show
      if (r.done) {
        await this.send({ cmd: "step", doc: this.doc, action: "prev" });
        return { past: "end" };
      }
      const now = await this.state(r);
      this.clicks = now.slide !== was.slide ? 0 : this.clicks + 1;
      return { index: now.slide };
    }
    if (was.slide === 0 && this.clicks <= 0) return { past: "start" };
    // at the slide its show started from: it starts again from the slide before
    if (was.slide === this.from && this.clicks <= 0) {
      await this.startAt(was.slide - 1);
      return { index: was.slide - 1 };
    }
    let now = await this.state(await this.send({ cmd: "step", doc: this.doc, action: "prev" }));
    // at its slide's start still: PowerPoint took a step back of the slide's own (an effect begun with it, a float, which it
    // undoes first; no click of the operator's), so once more, onto the slide before
    if (now.slide === was.slide && this.clicks <= 0 && was.slide > 0)
      now = await this.state(await this.send({ cmd: "step", doc: this.doc, action: "prev" }));
    // back onto the slide before: it shows built
    this.clicks =
      now.slide !== was.slide ? (this.steps[now.slide]?.clicks ?? 0) : Math.max(0, this.clicks - 1);
    return { index: now.slide };
  }

  /** The companion let go: it closes what this opened in PowerPoint. */
  dispose() {
    this.disposed = true;
    this.companion?.close();
  }
}
