#!/usr/bin/env bash
# Puts the desktop installers from apps/admin/release on the server and tells installed apps about them.
#
#   pnpm --filter admin desktop:pack      (build; see the README for all three systems)
#   bash deploy/publish-desktop.sh "What's new in this version"
#
# Installed apps read downloads/latest.json: a newer version there makes their "Update" button appear.
# Needs: RMS_SSH_KEY (default ~/.ssh/rms-prod.pem) and RMS_SSH_HOST (default ubuntu@13.235.204.58).
set -euo pipefail

cd "$(dirname "$0")/.."
KEY="${RMS_SSH_KEY:-$HOME/.ssh/rms-prod.pem}"
HOST="${RMS_SSH_HOST:-ubuntu@13.235.204.58}"
DEST=/var/www/rms-downloads
NOTES="${1:-}"
RELEASE=apps/admin/release
VERSION=$(node -p "require('./apps/admin/package.json').version")
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT

# Built file -> the name it has on the server (the website and the apps both use these names).
publish_name() {
  case "$1" in
    "RMS-Admin-$VERSION-win-x64.exe") echo "RMS-Admin-Setup.exe" ;;
    "RMS-Admin-$VERSION-mac-arm64.dmg") echo "RMS-Admin-mac-arm64.dmg" ;;
    "RMS-Admin-$VERSION-mac-x64.dmg") echo "RMS-Admin-mac-x64.dmg" ;;
    "RMS-Admin-$VERSION-linux-x86_64.AppImage") echo "RMS-Admin.AppImage" ;;
    "RMS-Admin-$VERSION-linux-amd64.deb") echo "RMS-Admin.deb" ;;
  esac
}

found=0
for path in "$RELEASE"/RMS-Admin-"$VERSION"-*; do
  [ -f "$path" ] || continue
  name=$(publish_name "$(basename "$path")")
  [ -n "$name" ] || continue
  cp "$path" "$STAGE/$name"
  found=$((found + 1))
done
[ "$found" -gt 0 ] || { echo "Nothing to publish: build version $VERSION first."; exit 1; }

# The manifest lists only what is uploaded, with each file's fingerprint (apps check it before opening a download).
NOTES="$NOTES" VERSION="$VERSION" STAGE="$STAGE" node -e '
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const files = {};
for (const name of fs.readdirSync(process.env.STAGE)) {
  const data = fs.readFileSync(path.join(process.env.STAGE, name));
  files[name] = { sha256: crypto.createHash("sha256").update(data).digest("hex"), size: data.length };
}
fs.writeFileSync(path.join(process.env.STAGE, "latest.json"), JSON.stringify({ version: process.env.VERSION, notes: process.env.NOTES, files }, null, 2) + "\n");
'

REMOTE_TMP="rms-publish-$VERSION"
ssh -i "$KEY" "$HOST" "mkdir -p ~/$REMOTE_TMP"
# Installers first, the manifest last, so an app never sees a version whose file isn't there yet.
for f in "$STAGE"/*; do
  [ "$(basename "$f")" = latest.json ] && continue
  scp -q -i "$KEY" "$f" "$HOST:$REMOTE_TMP/"
done
scp -q -i "$KEY" "$STAGE/latest.json" "$HOST:$REMOTE_TMP/"
ssh -i "$KEY" "$HOST" "sudo mkdir -p $DEST && for f in \$(ls ~/$REMOTE_TMP | grep -v '^latest.json\$'); do sudo install -m 644 ~/$REMOTE_TMP/\$f $DEST/\$f; done && sudo install -m 644 ~/$REMOTE_TMP/latest.json $DEST/latest.json && rm -r ~/$REMOTE_TMP"

echo "Published version $VERSION ($found files). Installed apps will offer the update."
