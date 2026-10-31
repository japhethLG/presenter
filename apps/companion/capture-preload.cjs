// The capture window's way out (capture.js): each picture to the companion.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("presenterCapture", {
  frame: (jpeg) => ipcRenderer.send("capture:frame", jpeg),
});
