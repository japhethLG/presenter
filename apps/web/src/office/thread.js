// Runs inside LibreOffice's own worker (zetajs loads it there). It converts a
// file to PDF, opened hidden; or opens one in LibreOffice's own window to
// edit, and saves it back in its own format and as a PDF. Served as is at
// office/thread.js (vite.config.ts), beside zetaHelper.js.
//
// The file LibreOffice has open is a copy in its memory, so its own file
// commands do nothing useful here: its Save (menu, toolbar, Ctrl+S) asks the
// app to save instead, and the others are taken out of its menus and toolbars
// and do nothing.
import { ZetaHelperThread } from "./zetaHelper.js";

const zeta = new ZetaHelperThread();
const { zetajs, css } = zeta;
const property = (Name, Value) => new css.beans.PropertyValue({ Name, Value });
/** The document open for editing. */
let editing = null;

function open(path, hidden) {
  const doc = zeta.desktop.loadComponentFromURL(
    `file://${path}`,
    hidden ? "_blank" : "_default",
    0,
    hidden ? [property("Hidden", true)] : [],
  );
  if (!doc) throw new Error("LibreOffice couldn't open it");
  return doc;
}

/** LibreOffice's file commands that act on its copy in memory, or on the window. */
const FILE_COMMANDS =
  /^\.uno:(SaveAs|SaveAll|SaveACopy|SaveAsRemote|SaveAsTemplate|Open|OpenRemote|OpenFromWriter|OpenFromCalc|OpenFromImpress|OpenTemplate|AddDirect|NewDoc|NewPresentation|NewWindow|CloseDoc|CloseWin|Quit|Reload|VersionDialog|ExportTo\w*|ExportDirectTo\w*|ExportAsPDF|Print|PrintDefault|PrintPreview|PrinterSetup|SendMail\w*|SendTo\w*|Signature|SignaturesMenu|SetDocumentProperties|Template\w*|EditDoc|RecentFileList|PickList|ShareDocument)$/;

/** Its Save sends the app's; the other file commands do nothing. */
function intercept(frame) {
  let master = null,
    slave = null;
  const save = zetajs.unoObject([css.frame.XDispatch], {
    dispatch() {
      zetajs.mainPort.postMessage({ cmd: "save-asked" });
    },
    addStatusListener(listener, url) {
      listener.statusChanged(
        new css.frame.FeatureStateEvent({ FeatureURL: url, IsEnabled: true, Requery: false }),
      );
    },
    removeStatusListener() {},
  });
  const interceptor = zetajs.unoObject([css.frame.XDispatchProviderInterceptor], {
    getSlaveDispatchProvider: () => slave,
    setSlaveDispatchProvider: (p) => (slave = p),
    getMasterDispatchProvider: () => master,
    setMasterDispatchProvider: (p) => (master = p),
    queryDispatch(url, target, flags) {
      if (url.Complete === ".uno:Save") return save;
      if (FILE_COMMANDS.test(url.Complete)) return null;
      return slave.queryDispatch(url, target, flags);
    },
    queryDispatches(requests) {
      return requests.map((r) => this.queryDispatch(r.FeatureURL, r.FrameName, r.SearchFlags));
    },
  });
  frame.registerDispatchProviderInterceptor(interceptor);
}

/**
 * Takes the file commands out of this document's menus and toolbar: the File
 * menu, and its toolbar buttons but Save. The document gets its own copy of
 * the bars (LibreOffice's shared ones can't be changed here); Word and
 * PowerPoint files don't keep it.
 */
function hideFileCommands(frame, doc) {
  const layout = frame.LayoutManager;
  const own = doc.getUIConfigurationManager();
  const command = (entry) => zetajs.fromAny(entry).find((p) => p.Name === "CommandURL")?.Value;
  for (const url of ["private:resource/menubar/menubar", "private:resource/toolbar/standardbar"]) {
    // a toolbar may not be made yet
    if (!layout.getElement(url)) layout.createElement(url);
    const bar = layout.getElement(url);
    if (!bar) continue;
    const items = bar.getSettings(true);
    for (let i = items.getCount() - 1; i >= 0; i--) {
      const c = zetajs.fromAny(command(items.getByIndex(i)));
      if (c === ".uno:PickList" || FILE_COMMANDS.test(c)) items.removeByIndex(i);
    }
    if (own.hasSettings(url)) own.replaceSettings(url, items);
    else own.insertSettings(url, items);
  }
}

const save = (doc, path, filter) =>
  doc.storeToURL(`file://${path}`, [property("Overwrite", true), property("FilterName", filter)]);

/** The presentation whose slideshow is playing (show mode), and its document. */
let showing = null;

/**
 * Plays a presentation's slideshow in the window, full screen. LibreOffice
 * never moves it on by itself: every slide waits for the app's next step
 * (`step`), whatever timings the file has, so the operator's own timing is the
 * only one. Resolves once the show runs.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Whether a slideshow still runs (a closed one can't be asked). */
const runs = (controller) => {
  try {
    return controller.isRunning();
  } catch {
    return false;
  }
};

/** Ends the slideshow playing, waits for it to stop, and closes its document. */
async function stopShow() {
  const old = showing;
  showing = null;
  if (!old) return;
  try {
    old.pres.end();
  } catch {}
  for (let i = 0; i < 50 && runs(old.controller); i++) await sleep(100);
  try {
    old.doc.close(false);
  } catch {}
}

async function startShow(path) {
  await stopShow();
  const doc = open(path, false);
  doc.getCurrentController().getFrame().getContainerWindow().FullScreen = true;
  // each slide on a click (Change 0), not after its time (1)
  const pages = doc.getDrawPages();
  for (let i = 0; i < pages.getCount(); i++)
    pages.getByIndex(i).setPropertyValue("Change", new zetajs.Any(zetajs.type.long, 0));
  const pres = doc.getPresentation();
  for (const [name, value] of [
    ["IsFullScreen", true],
    ["IsAutomatic", false],
    ["IsEndless", false],
    ["IsMouseVisible", false],
  ])
    pres.setPropertyValue(name, value);
  pres.start();
  for (const end = Date.now() + 20_000; Date.now() < end; await sleep(100)) {
    const c = pres.getController();
    if (c && runs(c)) {
      // the slides it shows, by their number among all of them: hidden ones are left out, as the app leaves them out
      const shown = [];
      for (let i = 0; i < pages.getCount(); i++)
        if (pages.getByIndex(i).getPropertyValue("Visible") !== false) shown.push(i);
      // this show's own: a show ended before still tells its listener things, which must not reach the next one
      const show = {
        doc,
        pres,
        controller: c,
        shown,
        played: false,
        ended: false,
        entered: Date.now(),
      };
      // told when a slide has played all its animations: then the next click would leave it
      c.addSlideShowListener(
        zetajs.unoObject([css.presentation.XSlideShowListener], {
          slideAnimationsEnded: () => (show.played = true),
          slideTransitionStarted() {
            Object.assign(show, { played: false, ended: false, entered: Date.now() });
            // a slide change can come after the command's answer: told as it happens
            setTimeout(
              () =>
                showing === show &&
                zetajs.mainPort.postMessage({ cmd: "moved", state: showState() }),
            );
          },
          slideTransitionEnded() {},
          // left forward from the last slide: LibreOffice's end of the show
          slideEnded(reverse) {
            if (!reverse && runs(c) && c.getCurrentSlideIndex() === shown.at(-1)) show.ended = true;
          },
          paused() {},
          resumed() {},
          hyperLinkClicked() {},
          beginEvent() {},
          endEvent() {},
          repeat() {},
          disposing() {},
        }),
      );
      showing = show;
      return;
    }
  }
  throw new Error("LibreOffice's slideshow didn't start");
}

/**
 * Where the show is: its slide, by its number among the slides it shows (-1
 * once it has stopped), how many it shows, whether the slide has played all
 * its animations (the next click would leave it), whether it went past the
 * last slide (LibreOffice's end of the show), and how long ago the slide came
 * (its transition began: LibreOffice tells when one begins, never when it ends).
 */
function showState() {
  const c = showing.controller;
  const running = c.isRunning();
  return {
    slide: running ? showing.shown.indexOf(c.getCurrentSlideIndex()) : -1,
    count: showing.shown.length,
    running,
    played: showing.played,
    ended: showing.ended,
    since: Date.now() - showing.entered,
  };
}

/**
 * One step of the show: the next click's effect (or the next slide), back
 * one, the next slide with its transition, a slide as it starts (by its
 * number among the slides shown), or none (`state`).
 */
async function step(action, index) {
  if (!showing) throw new Error("no slideshow is playing");
  const c = showing.controller;
  const before = c.getCurrentSlideIndex();
  if (action === "next") c.gotoNextEffect();
  else if (action === "prev") c.gotoPreviousEffect();
  else if (action === "nextSlide") c.gotoNextSlide();
  else if (action === "slide") c.gotoSlideIndex(showing.shown[index] ?? index);
  else if (action !== "state") throw new Error(`no such step: ${action}`);
  // the slide changes a moment after the command: where it is is read once it has
  if (action === "next" || action === "prev" || action === "nextSlide")
    for (let i = 0; i < 6 && c.getCurrentSlideIndex() === before && !showing.ended; i++)
      await sleep(50);
}

// one message at a time: a slideshow's start takes a while, and what comes after waits for it
let queue = Promise.resolve();
zeta.thrPort.onmessage = (e) => void (queue = queue.then(() => handle(e)));

async function handle(e) {
  const { cmd, id } = e.data;
  try {
    if (cmd === "show") {
      await startShow(e.data.from);
      return zetajs.mainPort.postMessage({ cmd: "done", id, ok: true, state: showState() });
    } else if (cmd === "step") {
      await step(e.data.action, e.data.index);
      return zetajs.mainPort.postMessage({ cmd: "done", id, ok: true, state: showState() });
    } else if (cmd === "convert") {
      const doc = open(e.data.from, true);
      save(doc, e.data.to, e.data.filter);
      doc.close(false);
    } else if (cmd === "open") {
      editing?.close(false);
      editing = open(e.data.from, false);
      const frame = editing.getCurrentController().getFrame();
      intercept(frame);
      try {
        hideFileCommands(frame, editing);
      } catch (err) {
        let message = String(err);
        try {
          message = String(zetajs.catchUnoException(err)?.Message || message);
        } catch {}
        console.debug("LibreOffice's menus as they are:", message, err?.stack);
      }
      // the window fills the canvas, as an app of its own
      frame.getContainerWindow().FullScreen = true;
    } else if (cmd === "save") {
      if (!editing) throw new Error("nothing is open");
      save(editing, e.data.to, e.data.filter);
      if (e.data.pdf) save(editing, e.data.pdf, e.data.pdfFilter);
    } else return;
    zetajs.mainPort.postMessage({ cmd: "done", id, ok: true });
  } catch (err) {
    // a LibreOffice exception carries its own message; anything else is an ordinary error
    let message = String(err?.message ?? err);
    try {
      message = String(zetajs.catchUnoException(err)?.Message || message);
    } catch {}
    zetajs.mainPort.postMessage({ cmd: "done", id, ok: false, message });
  }
}
zeta.thrPort.postMessage({ cmd: "ready" });
