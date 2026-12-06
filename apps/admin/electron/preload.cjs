const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rmsDesktop", {
  platform: process.platform,
  listSystemPrinters: () => ipcRenderer.invoke("printers:system"),
  listSerialPorts: () => ipcRenderer.invoke("printers:serial"),
  print: (job) => ipcRenderer.invoke("printers:print", job),
  version: () => ipcRenderer.invoke("update:version"),
  checkForUpdate: () => ipcRenderer.invoke("update:check"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  /** Download progress from 0 to 1. Returns a function that stops listening. */
  onUpdateProgress: (listener) => {
    const handler = (_event, fraction) => listener(fraction);
    ipcRenderer.on("update:progress", handler);
    return () => ipcRenderer.removeListener("update:progress", handler);
  },
});
