// Runs inside LibreOffice's own worker (zetajs loads it there): opens a file
// hidden, saves it as PDF with the filter it is given, and says so.
// Served as is at office/thread.js (vite.config.ts), beside zetaHelper.js.
import { ZetaHelperThread } from "./zetaHelper.js";

const zeta = new ZetaHelperThread();
const { zetajs, css } = zeta;
const property = (Name, Value) => new css.beans.PropertyValue({ Name, Value });

zeta.thrPort.onmessage = (e) => {
  if (e.data.cmd !== "convert") return;
  const { id, from, to, filter } = e.data;
  try {
    const doc = zeta.desktop.loadComponentFromURL(`file://${from}`, "_blank", 0, [property("Hidden", true)]);
    if (!doc) throw new Error("LibreOffice couldn't open it");
    doc.storeToURL(`file://${to}`, [property("Overwrite", true), property("FilterName", filter)]);
    doc.close(false);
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
