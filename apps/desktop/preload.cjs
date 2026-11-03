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
  /** A newer version of this app (updates.js): staged, to restart into; or one to download by hand (`manual`). 0.8 and later. */
  updates: {
    status: () => ipcRenderer.invoke("update:status"),
    install: () => ipcRenderer.invoke("update:install"),
    /** This app's version, and looking for a newer one now: the answer once the site is asked (updates.js check). 0.19 and later. */
    version: () => ipcRenderer.invoke("update:version"),
    check: () => ipcRenderer.invoke("update:check"),
    onReady: (callback) => {
      const listener = (_event, update) => callback(update);
      ipcRenderer.on("update:ready", listener);
      return () => ipcRenderer.removeListener("update:ready", listener);
    },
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
