import type { PrinterConnection } from "@workspace/shared";

/** A printer the phone can see: a USB printer on the OTG cable ("usb:VID:PID") or a paired Bluetooth printer (its address). */
export interface PhonePrinter {
  id: string;
  name: string;
}

/**
 * The Android app's printing layer. It sends the same ESC/POS bytes the desktop app does, straight to a USB printer
 * on an OTG cable, a paired Bluetooth printer, or a network printer (IP, port 9100).
 */
export interface PhoneBridge {
  listPrinters(): Promise<{ usb: PhonePrinter[]; bluetooth: PhonePrinter[]; error?: string }>;
  print(job: { connection: PrinterConnection; address: string; bytes: string }): Promise<{ ok: true } | { ok: false; error: string }>;
}

/** The Android app marks its web view, so the screens know at once, before the bridge itself has arrived. */
export const inPhoneApp = typeof navigator !== "undefined" && /RMSApp\//.test(navigator.userAgent);

/** The bridge, once the app has put it on the page (it does so as each page finishes loading). */
export async function phonePrinting(): Promise<PhoneBridge | undefined> {
  if (!inPhoneApp) return undefined;
  for (let i = 0; i < 30; i++) {
    const bridge = (window as unknown as { rmsPhone?: PhoneBridge }).rmsPhone;
    if (bridge) return bridge;
    await new Promise((r) => setTimeout(r, 100));
  }
  return undefined;
}

/** Bytes as base64, for the trip across to the app. */
export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
