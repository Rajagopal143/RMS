// Update check and download for the desktop app. No Electron imports, so it can be tested with plain Node.
//
// The server publishes `latest.json` next to the installers (see deploy/publish-desktop.sh):
//   { "version": "1.1.0", "notes": "…", "files": { "RMS-Admin-Setup.exe": { "sha256": "…", "size": 123 }, … } }
// The installer to fetch is chosen here from the computer's own system, never from the file, and its
// SHA-256 must match what the manifest says before it is ever opened.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DEFAULT_BASE = "https://rms.makeyourb.com/downloads";

/** The installer for this computer, as named on the server. */
function installerName(platform, arch) {
  if (platform === "win32") return "RMS-Admin-Setup.exe";
  if (platform === "darwin") return arch === "arm64" ? "RMS-Admin-mac-arm64.dmg" : "RMS-Admin-mac-x64.dmg";
  if (platform === "linux") return "RMS-Admin.AppImage";
  return null;
}

/** True when version a is newer than b ("1.10.0" > "1.9.2"). Anything that isn't plain numbers counts as not newer. */
function isNewer(a, b) {
  const parse = (v) => (/^\d+(\.\d+){0,2}$/.test(String(v)) ? String(v).split(".").map(Number) : null);
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

async function checkForUpdate({ base = DEFAULT_BASE, current, platform, arch }) {
  const file = installerName(platform, arch);
  if (!file) throw new Error("Updates aren't available for this system");
  const res = await fetch(`${base}/latest.json`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Couldn't check for updates (${res.status})`);
  const manifest = await res.json();
  const entry = manifest?.files?.[file];
  const available = isNewer(manifest?.version, current) && !!entry && /^[0-9a-f]{64}$/.test(entry.sha256 ?? "");
  return {
    current,
    latest: String(manifest?.version ?? current),
    available,
    notes: typeof manifest?.notes === "string" ? manifest.notes : "",
    file,
    size: entry?.size ?? 0,
    sha256: entry?.sha256 ?? "",
  };
}

/** Downloads the installer into `dir`, checking its fingerprint. Returns the saved path. */
async function downloadUpdate({ base = DEFAULT_BASE, info, dir, onProgress = () => {} }) {
  const res = await fetch(`${base}/${info.file}`, { cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`Couldn't download the update (${res.status})`);
  const total = Number(res.headers.get("content-length")) || info.size || 0;
  await fs.promises.mkdir(dir, { recursive: true });
  const target = path.join(dir, `RMS-Admin-${info.latest}-${info.file.replace(/^RMS-Admin-?/, "") || info.file}`);
  const partial = `${target}.part`;
  const hash = crypto.createHash("sha256");
  const out = fs.createWriteStream(partial);
  let got = 0;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk);
      got += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
      if (total) onProgress(Math.min(got / total, 1));
    }
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
    if (hash.digest("hex") !== info.sha256) throw new Error("The download was damaged. Try again.");
    await fs.promises.rename(partial, target);
    return target;
  } catch (err) {
    out.destroy();
    await fs.promises.rm(partial, { force: true });
    throw err;
  }
}

module.exports = { DEFAULT_BASE, installerName, isNewer, checkForUpdate, downloadUpdate };
