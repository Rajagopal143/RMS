/** The Gemini Live connection, and microphone capture and playback for talking to it. */
import { Behavior, GoogleGenAI, Modality, type FunctionCall, type FunctionDeclaration, type FunctionResponse, type LiveServerMessage } from "@google/genai";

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
  onClosed(reason: string): void;
}

export interface LiveConnection {
  sendText(text: string): void;
  sendAudio(base64: string): void;
  respond(responses: FunctionResponse[]): void;
  close(): void;
  /** Lets a new connection carry on the same conversation. */
  resumeHandle(): string | undefined;
}

export async function connectLive(
  options: { token: string; model: string; instruction: string; declarations: Declaration[]; resumeHandle?: string },
  handlers: LiveHandlers,
): Promise<LiveConnection> {
  const ai = new GoogleGenAI({ apiKey: options.token, httpOptions: { apiVersion: "v1beta" } });
  let handle = options.resumeHandle;

  const declarations: FunctionDeclaration[] = options.declarations.map((d) => ({
    name: d.name,
    description: d.description,
    parametersJsonSchema: d.parameters,
    // Wait for each result before talking on, so the reply is about what really happened.
    ...(options.model.startsWith("gemini-3.1") ? {} : { behavior: Behavior.BLOCKING }),
  }));

  const session = await ai.live.connect({
    model: options.model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: { parts: [{ text: options.instruction }] },
      tools: [{ functionDeclarations: declarations }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      sessionResumption: handle ? { handle } : {},
      contextWindowCompression: { slidingWindow: {} },
    },
    callbacks: {
      onmessage: (message: LiveServerMessage) => {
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
      },
      onerror: (e) => console.error("Voice assistant connection error", e.message),
      onclose: (e) => handlers.onClosed(e.reason),
    },
  });

  return {
    sendText: (text) => session.sendRealtimeInput({ text }),
    sendAudio: (data) => session.sendRealtimeInput({ audio: { data, mimeType: "audio/pcm;rate=16000" } }),
    respond: (functionResponses) => session.sendToolResponse({ functionResponses }),
    close: () => session.close(),
    resumeHandle: () => handle,
  };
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
