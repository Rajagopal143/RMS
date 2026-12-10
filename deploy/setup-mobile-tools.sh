#!/usr/bin/env bash
# Downloads what's needed to build the Android app into .toolchain/ (not committed, not system-wide):
# Java 17, the Android SDK and Flutter. Run once; running it again skips what's already there.
#
#   bash deploy/setup-mobile-tools.sh
#
# Installing the Android SDK means accepting Google's Android SDK license.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TC="$ROOT/.toolchain"
mkdir -p "$TC"
cd "$TC"

case "$(uname -m)" in
  x86_64) JAVA_ARCH=x64; FLUTTER_ARCH=x64 ;;
  arm64) JAVA_ARCH=aarch64; FLUTTER_ARCH=arm64 ;;
  *) echo "Unsupported processor: $(uname -m)"; exit 1 ;;
esac

step() { printf '\n==> %s\n' "$1"; }

step "Java 17"
if [ ! -d jdk ]; then
  curl -fL --retry 3 --progress-bar -o jdk.tar.gz "https://api.adoptium.net/v3/binary/latest/17/ga/mac/$JAVA_ARCH/jdk/hotspot/normal/eclipse"
  mkdir jdk && tar -xzf jdk.tar.gz -C jdk --strip-components=1 && rm jdk.tar.gz
fi
export JAVA_HOME="$TC/jdk/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
java -version 2>&1 | head -1

step "Android command-line tools"
SDK="$TC/android-sdk"
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  mkdir -p "$SDK/cmdline-tools"
  curl -fL --retry 3 --progress-bar -o cmdline-tools.zip "https://dl.google.com/android/repository/commandlinetools-mac-11076708_latest.zip"
  unzip -q cmdline-tools.zip -d "$SDK/cmdline-tools" && mv "$SDK/cmdline-tools/cmdline-tools" "$SDK/cmdline-tools/latest" && rm cmdline-tools.zip
fi
SDKMANAGER="$SDK/cmdline-tools/latest/bin/sdkmanager"

step "Android SDK license and packages"
yes | "$SDKMANAGER" --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true
"$SDKMANAGER" --sdk_root="$SDK" "platform-tools" "platforms;android-35" "build-tools;35.0.0"

step "Flutter"
if [ ! -d flutter ]; then
  URL=$(FLUTTER_ARCH="$FLUTTER_ARCH" node -e '
    fetch("https://storage.googleapis.com/flutter_infra_release/releases/releases_macos.json").then((r) => r.json()).then((j) => {
      const stable = j.releases.find((r) => r.hash === j.current_release.stable && (r.dart_sdk_arch ?? "x64") === process.env.FLUTTER_ARCH);
      console.log(`${j.base_url}/${stable.archive}`);
    });')
  echo "$URL"
  curl -fL --retry 3 --progress-bar -o flutter.zip "$URL"
  unzip -q flutter.zip && rm flutter.zip
fi
export PATH="$TC/flutter/bin:$PATH"
flutter config --no-analytics --android-sdk "$SDK" --jdk-dir "$JAVA_HOME" >/dev/null
flutter precache --android >/dev/null

step "Ready"
flutter --version | head -1
cat > "$TC/env.sh" <<EOF
export JAVA_HOME="$JAVA_HOME"
export ANDROID_HOME="$SDK"
export ANDROID_SDK_ROOT="$SDK"
export PATH="$TC/flutter/bin:$JAVA_HOME/bin:$SDK/platform-tools:\$PATH"
EOF
echo "Use it with:  source $TC/env.sh"
