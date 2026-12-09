// Electron main process: hosts the admin UI and talks to printers the browser can't reach.
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("node:path");
const net = require("node:net");
const fs = require("node:fs");

const DEV_URL = process.env.ELECTRON_START_URL || "http://localhost:5173";
let mainWindow = null;

// The same "RMS." icon as the web app; the built copy lives in dist/ once packaged.
const ICON = path.join(__dirname, app.isPackaged ? "../dist/icon-512.png" : "../public/icon-512.png");

function createWindow() {
  mainWindow = new BrowserWindow({
    // Opens filling the screen (see maximize below). These are the sizes it returns to when restored.
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    title: "RMS Admin",
    icon: ICON,
    backgroundColor: "#F3F4F1",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
    },
  });
  mainWindow.maximize();
  if (app.isPackaged) mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  else mainWindow.loadURL(DEV_URL);
}

// ---- Transports ----

function printNetwork(address, bytes) {
  const [host, portText] = address.split(":");
  const port = Number(portText) || 9100;
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(7000, () => {
      socket.destroy();
      reject(new Error(`No answer from printer at ${host}:${port}`));
    });
    socket.on("connect", () => socket.end(Buffer.from(bytes)));
    socket.on("close", (hadError) => !hadError && resolve());
    socket.on("error", (err) => reject(new Error(`Can't reach printer at ${host}:${port} (${err.code || err.message})`)));
  });
}

/** Bluetooth SPP printers show up as serial ports: /dev/tty.* (macOS), /dev/rfcomm* (Linux), COMn (Windows). */
function isSerialPath(address) {
  return /^(\/dev\/|COM\d+$|\\\\\.\\COM\d+$)/i.test(address);
}

function printSerial(address, bytes) {
  const target = /^COM\d+$/i.test(address) ? `\\\\.\\${address}` : address;
  return fs.promises.writeFile(target, Buffer.from(bytes)).catch((err) => {
    throw new Error(`Can't write to ${address} (${err.code || err.message}). Is the printer paired and on?`);
  });
}

/** OS-installed printers (USB, or Bluetooth paired as a system printer) via the print driver. */
async function printSystem(deviceName, html, paper) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    // The page is as wide as the paper, and as long as set, or as long as the bill turned out (96 CSS pixels to an inch).
    const widthMm = Number(paper?.paperWidth) || 80;
    const contentPx = await win.webContents.executeJavaScript("document.documentElement.scrollHeight");
    const heightMm = Number(paper?.paperHeight) || Math.max(Math.ceil((contentPx * 25.4) / 96) + 4, 30);
    await new Promise((resolve, reject) => {
      win.webContents.print(
        {
          silent: true,
          deviceName: deviceName || undefined,
          printBackground: false,
          margins: { marginType: "none" },
          // Microns.
          pageSize: { width: Math.round(widthMm * 1000), height: Math.round(heightMm * 1000) },
        },
        (success, reason) => (success ? resolve() : reject(new Error(`Printer "${deviceName || "default"}" failed: ${reason}`))),
      );
    });
  } finally {
    win.destroy();
  }
}

// ---- IPC ----

ipcMain.handle("printers:system", async () => {
  const list = await mainWindow.webContents.getPrintersAsync();
  return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
});

ipcMain.handle("printers:serial", async () => {
  if (process.platform === "win32") return [];
  try {
    const entries = await fs.promises.readdir("/dev");
    return entries
      .filter((n) => /^(cu\.|tty\.|rfcomm|ttyUSB|ttyACM)/.test(n) && !/Bluetooth-Incoming-Port|debug-console/.test(n))
      .map((n) => `/dev/${n}`);
  } catch {
    return [];
  }
});

ipcMain.handle("printers:print", async (_event, job) => {
  const { printer, bytes, html } = job;
  try {
    if (printer.connection === "network") {
      if (!printer.address) throw new Error("Add the printer's IP address first");
      await printNetwork(printer.address, bytes);
    } else if (printer.connection === "bluetooth" && isSerialPath(printer.address)) {
      await printSerial(printer.address, bytes);
    } else {
      await printSystem(printer.address, html, printer);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ---- Updates: the installer for this computer is fetched from the website's downloads folder ----

const updater = require("./updater.cjs");
const UPDATE_BASE = process.env.RMS_UPDATE_URL || updater.DEFAULT_BASE;
let pendingUpdate = null;

ipcMain.handle("update:version", () => app.getVersion());

ipcMain.handle("update:check", async () => {
  try {
    const info = await updater.checkForUpdate({ base: UPDATE_BASE, current: app.getVersion(), platform: process.platform, arch: process.arch });
    pendingUpdate = info.available ? info : null;
    return { ok: true, ...info };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("update:install", async () => {
  if (!pendingUpdate) return { ok: false, error: "Check for updates first" };
  try {
    const file = await updater.downloadUpdate({
      base: UPDATE_BASE,
      info: pendingUpdate,
      dir: app.getPath("downloads"),
      onProgress: (fraction) => mainWindow?.webContents.send("update:progress", fraction),
    });
    if (process.platform === "linux") {
      await fs.promises.chmod(file, 0o755);
      shell.showItemInFolder(file);
      return { ok: true, done: `Saved to ${file}. Close RMS Admin and open the new file.` };
    }
    const failed = await shell.openPath(file);
    if (failed) return { ok: false, error: `Downloaded to ${file}, but it wouldn't open: ${failed}` };
    if (process.platform === "win32") {
      // The installer replaces this app, so it must not be running.
      setTimeout(() => app.quit(), 1500);
      return { ok: true, done: "The installer is opening. RMS Admin will close so it can finish." };
    }
    return { ok: true, done: "Drag RMS Admin onto Applications and choose Replace, then open it again." };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

app.whenReady().then(() => {
  // macOS takes the dock icon from the app bundle, so set it while running unpackaged.
  if (process.platform === "darwin" && app.dock) app.dock.setIcon(ICON);
  createWindow();
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
