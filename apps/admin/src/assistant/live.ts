/**
 * The voice connection, and microphone capture and playback for talking over it. Conversations go
 * through the API, which passes them to Gemini and meters what the restaurant uses.
 */
import type { FunctionCall, FunctionResponse, LiveServerMessage } from "@google/genai";

export type { FunctionCall, FunctionResponse };

export interface Declaration {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
}

export interface LiveHandlers {
  onUserText(text: string): void;
  onModelText(text: string): void;
  onTurnEnd(): void;
  onToolCalls(calls: FunctionCall[]): void;
  onToolsCancelled(ids: string[]): void;
  onAudio(base64: string): void;
  /** The user started talking over the reply. */
  onInterrupted(): void;
  /** `final`: the server ended it on purpose, so don't reconnect. */
  onClosed(reason: string, final: boolean): void;
}

export interface LiveConnection {
  sendText(text: string): void;
  sendAudio(base64: string): void;
  /** A JPEG from readPhoto. */
  sendImage(base64: string): void;
  respond(responses: FunctionResponse[]): void;
  close(): void;
  /** Lets a new connection carry on the same conversation. */
  resumeHandle(): string | undefined;
}

export async function connectLive(
  options: { url: string; instruction: string; declarations: Declaration[]; resumeHandle?: string },
  handlers: LiveHandlers,
): Promise<LiveConnection> {
  const socket = new WebSocket(options.url);
  let handle = options.resumeHandle;
  let ending: { reason: string; final: boolean } | undefined;
  const send = (payload: unknown) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  };

  function fromGemini(message: LiveServerMessage) {
    const update = message.sessionResumptionUpdate;
    if (update?.resumable && update.newHandle) handle = update.newHandle;
    const content = message.serverContent;
    if (content?.interrupted) handlers.onInterrupted();
    for (const part of content?.modelTurn?.parts ?? []) {
      if (part.inlineData?.data) handlers.onAudio(part.inlineData.data);
    }
    if (content?.inputTranscription?.text) handlers.onUserText(content.inputTranscription.text);
    if (content?.outputTranscription?.text) handlers.onModelText(content.outputTranscription.text);
    if (content?.turnComplete) handlers.onTurnEnd();
    if (message.toolCall?.functionCalls?.length) handlers.onToolCalls(message.toolCall.functionCalls);
    if (message.toolCallCancellation?.ids?.length) handlers.onToolsCancelled(message.toolCallCancellation.ids);
  }

  await new Promise<void>((resolve, reject) => {
    let ready = false;
    socket.onopen = () => send({ type: "start", instruction: options.instruction, declarations: options.declarations, resumeHandle: handle });
    socket.onmessage = (event) => {
      const data = JSON.parse(String(event.data));
      if (data.type === "gemini") fromGemini(data.message);
      else if (data.type === "closed") ending = { reason: data.reason, final: data.final };
      else if (data.type === "error") reject(new Error(data.message));
      else if (data.type === "ready") {
        ready = true;
        resolve();
      }
    };
    socket.onclose = () => {
      if (!ready) reject(new Error("Couldn't reach the voice service. Check your connection."));
      else handlers.onClosed(ending?.reason ?? "The connection was lost.", ending?.final ?? false);
    };
  });

  return {
    sendText: (text) => send({ type: "text", text }),
    sendAudio: (data) => send({ type: "audio", data }),
    sendImage: (data) => send({ type: "image", data }),
    respond: (responses) => send({ type: "toolResponse", responses }),
    close: () => socket.close(),
    resumeHandle: () => handle,
  };
}

// ---- Photos ----

/** The relay takes a message of up to a megabyte. */
const LARGEST_PHOTO = 900_000;

/** Shrinks a photo so it travels quickly while small print stays readable. Returns a JPEG data URL. */
export async function readPhoto(file: File): Promise<string> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("That file isn't a photo this browser can open. Try a JPEG or PNG.");
  });
  try {
    for (const [side, quality] of [[2000, 0.82], [1600, 0.75], [1200, 0.7], [900, 0.65]] as const) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      const draw = canvas.getContext("2d")!;
      // JPEG has no see-through: without this a transparent screenshot turns black.
      draw.fillStyle = "#fff";
      draw.fillRect(0, 0, canvas.width, canvas.height);
      draw.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length < LARGEST_PHOTO) return url;
    }
    throw new Error("That photo is too detailed to send. Try cropping it.");
  } finally {
    picture.close();
  }
}

// ---- Audio ----

const CAPTURE_WORKLET = `
class RmsCapture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor("rms-capture", RmsCapture);
`;

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Captures the microphone as 16-bit, 16 kHz PCM in tenth-of-a-second pieces. */
export async function startMicrophone(onChunk: (base64: string) => void): Promise<() => void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser only allows the microphone on https");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const context = new AudioContext();
  const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: "application/javascript" }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  await context.resume();

  const ratio = context.sampleRate / 16000;
  const wanted = Math.ceil(1600 * ratio);
  let buffered: number[] = [];
  const capture = new AudioWorkletNode(context, "rms-capture");
  capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
    for (const sample of event.data) buffered.push(sample);
    if (buffered.length < wanted) return;
    const input = buffered;
    buffered = [];
    const pcm = new Int16Array(Math.floor(input.length / ratio));
    for (let i = 0; i < pcm.length; i++) {
      const at = i * ratio;
      const low = Math.floor(at);
      const value = input[low]! + ((input[low + 1] ?? input[low]!) - input[low]!) * (at - low);
      pcm[i] = Math.max(-1, Math.min(1, value)) * 0x7fff;
    }
    onChunk(toBase64(new Uint8Array(pcm.buffer)));
  };
  context.createMediaStreamSource(stream).connect(capture);

  return () => {
    capture.port.onmessage = null;
    for (const track of stream.getTracks()) track.stop();
    void context.close();
  };
}

/** Plays the reply's 16-bit, 24 kHz PCM pieces one after another. */
export function createSpeaker(context: AudioContext) {
  let playhead = 0;
  const playing = new Set<AudioBufferSourceNode>();
  const stopAll = () => {
    for (const source of playing) source.stop();
    playing.clear();
    playhead = 0;
  };
  return {
    play(base64: string) {
      const binary = atob(base64);
      const samples = new Float32Array(Math.floor(binary.length / 2));
      for (let i = 0; i < samples.length; i++) {
        const value = binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8);
        samples[i] = (value >= 0x8000 ? value - 0x10000 : value) / 0x8000;
      }
      if (samples.length === 0) return;
      const buffer = context.createBuffer(1, samples.length, 24000);
      buffer.copyToChannel(samples, 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => playing.delete(source);
      playhead = Math.max(playhead, context.currentTime);
      source.start(playhead);
      playhead += buffer.duration;
      playing.add(source);
    },
    stopAll,
    /** Seconds of reply still to be heard. */
    remaining: () => Math.max(0, playhead - context.currentTime),
    close() {
      stopAll();
      void context.close();
    },
  };
}
