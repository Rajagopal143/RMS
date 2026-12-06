/**
 * Hands-free: a Bluetooth headphone, keypad or clicker drives the screen. One press acts, a double
 * press takes it back.
 *
 * It's always on. Headphone buttons only reach a web page that is playing something, so a silent
 * track plays, started by the first touch (phones allow sound no other way). They send play/pause
 * (one press) and next or previous (double press). Phones keep the volume buttons to themselves;
 * keypads and clickers that send ordinary keys work directly.
 */
import { useEffect, useRef } from "react";

const ONE = new Set(["+", "=", "Enter", " ", "PageDown", "ArrowRight", "ArrowUp", "AudioVolumeUp", "VolumeUp"]);
const BACK = new Set(["-", "PageUp", "ArrowLeft", "ArrowDown", "Backspace", "AudioVolumeDown", "VolumeDown"]);
/** Two presses closer together than this count as a double press. */
const DOUBLE_MS = 400;

/** Ten seconds of silence as a WAV file. Shorter tracks don't get the phone's media buttons. */
function silence() {
  const rate = 8000;
  const samples = rate * 10;
  const view = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // 8 bit, where 128 is silence
  text(36, "data");
  view.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) view.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([view.buffer], { type: "audio/wav" }));
}

export function speak(words: string) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(words));
}

export function useRemoteButtons(actions: { press(): void; back(): void }) {
  // The listeners are set up once; they always call the newest actions.
  const latest = useRef(actions);
  latest.current = actions;

  useEffect(() => {
    const url = silence();
    const track = new Audio(url);
    track.loop = true;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    function key(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!ONE.has(e.key) && !BACK.has(e.key)) return;
      // Someone typing, or answering "Sign out?", keeps their keys.
      if ((e.target as HTMLElement).closest?.("input, textarea, select") || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault();
      if (BACK.has(e.key)) return latest.current.back();
      if (waiting) {
        clearTimeout(waiting);
        waiting = undefined;
        latest.current.back();
      } else {
        waiting = setTimeout(() => {
          waiting = undefined;
          latest.current.press();
        }, DOUBLE_MS);
      }
    }
    window.addEventListener("keydown", key);

    const media = "mediaSession" in navigator ? navigator.mediaSession : null;
    const keepPlaying = () => {
      void track
        .play()
        .then(() => media && (media.playbackState = "playing"))
        .catch(() => undefined);
    };
    window.addEventListener("pointerup", keepPlaying);
    window.addEventListener("keydown", keepPlaying);
    const handlers: [MediaSessionAction, () => void][] = [
      ["play", () => latest.current.press()],
      ["pause", () => latest.current.press()],
      ["nexttrack", () => latest.current.back()],
      ["previoustrack", () => latest.current.back()],
    ];
    if (media) {
      media.metadata = new MediaMetadata({ title: "Headphone buttons are on", artist: "RMS Worker" });
      for (const [action, run] of handlers) {
        media.setActionHandler(action, () => {
          keepPlaying();
          run();
        });
      }
      keepPlaying();
    }

    // The buttons stop working once the screen sleeps, so it's kept awake where the phone allows.
    let lock: WakeLockSentinel | null = null;
    const awake = () => {
      if (document.visibilityState !== "visible") return;
      keepPlaying();
      navigator.wakeLock
        ?.request("screen")
        .then((l) => (lock = l))
        .catch(() => undefined);
    };
    awake();
    document.addEventListener("visibilitychange", awake);

    return () => {
      clearTimeout(waiting);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keydown", keepPlaying);
      window.removeEventListener("pointerup", keepPlaying);
      track.pause();
      URL.revokeObjectURL(url);
      document.removeEventListener("visibilitychange", awake);
      void lock?.release().catch(() => undefined);
      if (media) {
        for (const [action] of handlers) media.setActionHandler(action, null);
        media.metadata = null;
        media.playbackState = "none";
      }
    };
  }, []);
}
