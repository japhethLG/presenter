// Runs inside LibreOffice's own worker (zetajs loads it there). It converts a
// file to PDF, opened hidden; or opens one in LibreOffice's own window to
// edit, and saves it back in its own format and as a PDF. Served as is at
// office/thread.js (vite.config.ts), beside zetaHelper.js.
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
      // the window fills the canvas, as an app of its own
      editing.getCurrentController().getFrame().getContainerWindow().FullScreen = true;
    } else if (cmd === "save") {
      if (!editing) throw new Error("nothing is open");
      save(editing, e.data.to, e.data.filter);
      save(editing, e.data.pdf, e.data.pdfFilter);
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
