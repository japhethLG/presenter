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
  const doc = zeta.desktop.loadComponentFromURL(`file://${path}`, hidden ? "_blank" : "_default", 0, hidden ? [property("Hidden", true)] : []);
  if (!doc) throw new Error("LibreOffice couldn't open it");
  return doc;
}

/** LibreOffice's file commands that act on its copy in memory, or on the window. */
const FILE_COMMANDS = /^\.uno:(SaveAs|SaveAll|SaveACopy|SaveAsRemote|SaveAsTemplate|Open|OpenRemote|OpenFromWriter|OpenFromCalc|OpenFromImpress|OpenTemplate|AddDirect|NewDoc|NewPresentation|NewWindow|CloseDoc|CloseWin|Quit|Reload|VersionDialog|ExportTo\w*|ExportDirectTo\w*|ExportAsPDF|Print|PrintDefault|PrintPreview|PrinterSetup|SendMail\w*|SendTo\w*|Signature|SignaturesMenu|SetDocumentProperties|Template\w*|EditDoc|RecentFileList|PickList|ShareDocument)$/;

/** Its Save sends the app's; the other file commands do nothing. */
function intercept(frame) {
  let master = null, slave = null;
  const save = zetajs.unoObject([css.frame.XDispatch], {
    dispatch() {
      zetajs.mainPort.postMessage({ cmd: "save-asked" });
    },
    addStatusListener(listener, url) {
      listener.statusChanged(new css.frame.FeatureStateEvent({ FeatureURL: url, IsEnabled: true, Requery: false }));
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

const save = (doc, path, filter) => doc.storeToURL(`file://${path}`, [property("Overwrite", true), property("FilterName", filter)]);

zeta.thrPort.onmessage = (e) => {
  const { cmd, id } = e.data;
  try {
    if (cmd === "convert") {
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
};
zeta.thrPort.postMessage({ cmd: "ready" });
