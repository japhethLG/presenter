// What the operator window can ask of the desktop app (window.presenterDesktop):
// Presenter Companion's port and starting it, the displays, switching the phone remote on and off, publishing the
// live state to it, and receiving its commands.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("presenterDesktop", {
  /** Presenter Companion on this computer (apps/companion): its port, the website's too; starting it (installed first, as this app carries it). */
  companion: {
    port: () => ipcRenderer.invoke("companion:port"),
    start: () => ipcRenderer.invoke("companion:start"),
  },
  screens: {
    list: () => ipcRenderer.invoke("screens:list"),
  },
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
