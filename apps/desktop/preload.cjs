// What the operator window can ask of the desktop app (window.presenterDesktop):
// switching the phone remote on and off, publishing the live state to it, and
// receiving its commands.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("presenterDesktop", {
  remote: {
    start: () => ipcRenderer.invoke("remote:start"),
    stop: () => ipcRenderer.invoke("remote:stop"),
    status: () => ipcRenderer.invoke("remote:status"),
    publish: (state) => ipcRenderer.send("remote:publish", state),
    onCommand: (callback) => {
      const listener = (_event, command) => callback(command);
      ipcRenderer.on("remote:command", listener);
      return () => ipcRenderer.removeListener("remote:command", listener);
    },
  },
});
