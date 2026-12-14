/**
 * Voice conversations pass through here on their way to Gemini, so the server itself meters what
 * each restaurant uses. The app sends audio and tool results; this relays them and Gemini's replies,
 * and records every reply's token counts and cost. The Gemini key never leaves the server.
 */
import type { Server } from "node:http";
import { Behavior, GoogleGenAI, MediaResolution, Modality, type LiveServerMessage, type Session, type UsageMetadata } from "@google/genai";
import { count, eq, sql } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import { db, users, voicePricing, voiceSessions } from "@workspace/db";
import { JWT_SECRET, assertRestaurantAccess, ownerShopIds } from "./auth.js";
import { enabledFeatures } from "./features.js";
import { HttpError } from "./http.js";

export const VOICE_PATH = "/api/assistant/live";
/** A conversation nobody is taking part in still sends audio, and audio costs money. */
const IDLE_MS = 90_000;
const LONGEST_MS = 30 * 60_000;

// ---- Prices ----

/** Google's paid prices for the Live models (US dollars per million tokens), December 2026. */
export const DEFAULT_PRICING = { marginPercent: 20, usdInr: 93, textInUsd: 0.75, audioInUsd: 3, imageInUsd: 1, textOutUsd: 4.5, audioOutUsd: 12 };

export async function currentPricing() {
  await db.insert(voicePricing).values({ id: 1, ...DEFAULT_PRICING }).onConflictDoNothing();
  const [row] = await db.select().from(voicePricing).where(eq(voicePricing.id, 1));
  return row!;
}
type Pricing = Awaited<ReturnType<typeof currentPricing>>;

interface Tokens {
  textIn: number;
  audioIn: number;
  imageIn: number;
  textOut: number;
  audioOut: number;
  thought: number;
}

/** One reply's tokens, split the way Google prices them. Anything not marked as audio or a picture is charged as text. */
export function tokensOf(usage: UsageMetadata): Tokens {
  const counted = (details: UsageMetadata["promptTokensDetails"], ...kinds: string[]) =>
    (details ?? []).filter((d) => kinds.includes(String(d.modality))).reduce((sum, d) => sum + (d.tokenCount ?? 0), 0);
  const audioIn = counted(usage.promptTokensDetails, "AUDIO");
  const imageIn = counted(usage.promptTokensDetails, "IMAGE", "VIDEO", "DOCUMENT");
  const audioOut = counted(usage.responseTokensDetails, "AUDIO");
  return {
    audioIn,
    imageIn,
    textIn: Math.max(0, (usage.promptTokenCount ?? 0) - audioIn - imageIn),
    audioOut,
    textOut: Math.max(0, (usage.responseTokenCount ?? 0) - audioOut),
    thought: usage.thoughtsTokenCount ?? 0,
  };
}

/** Tokens times dollars-per-million-tokens is millionths of a dollar. Thinking is billed as text output. */
export const costMicroUsd = (t: Tokens, p: Pricing) =>
  Math.round(t.textIn * p.textInUsd + t.audioIn * p.audioInUsd + t.imageIn * p.imageInUsd + (t.textOut + t.thought) * p.textOutUsd + t.audioOut * p.audioOutUsd);

// Money is worked out from each session's own cost, rate and margin. In paise.
const googlePaise = sql<number>`coalesce(sum(${voiceSessions.costMicroUsd} / 1000000.0 * ${voiceSessions.usdInr} * 100), 0)::float8`;
const chargePaise = sql<number>`coalesce(sum(${voiceSessions.costMicroUsd} / 1000000.0 * ${voiceSessions.usdInr} * 100 * (1 + ${voiceSessions.marginPercent} / 100)), 0)::float8`;
const total = (column: Parameters<typeof sql>[1]) => sql<number>`coalesce(sum(${column}), 0)::int`;

/** Columns that add up any set of sessions. */
export const usageTotals = {
  sessions: count(voiceSessions.id),
  seconds: total(voiceSessions.seconds),
  turns: total(voiceSessions.turns),
  textInTokens: total(voiceSessions.textInTokens),
  audioInTokens: total(voiceSessions.audioInTokens),
  imageInTokens: total(voiceSessions.imageInTokens),
  textOutTokens: total(sql`${voiceSessions.textOutTokens} + ${voiceSessions.thoughtTokens}`),
  audioOutTokens: total(voiceSessions.audioOutTokens),
  googlePaise,
  chargePaise,
};

/** The start and end of a "YYYY-MM" month in the server's (the restaurant's) time. */
export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return { start: new Date(y, m - 1, 1), end: new Date(y, m, 1) };
}

// ---- Model ----

/** Newest first. The first one the API key can use wins, unless GEMINI_LIVE_MODEL names one. */
const LIVE_MODELS = ["gemini-4-live", "gemini-3.8-live", "gemini-3.1-flash-live-preview"];
let foundModel: string | null = null;

async function liveModel(ai: GoogleGenAI): Promise<string> {
  if (process.env.GEMINI_LIVE_MODEL) return process.env.GEMINI_LIVE_MODEL;
  if (foundModel) return foundModel;
  const available = new Set<string>();
  for await (const model of await ai.models.list()) {
    if (model.name) available.add(model.name.replace(/^models\//, ""));
  }
  const match = LIVE_MODELS.find((m) => available.has(m));
  if (!match) throw new HttpError(502, "This Gemini API key has no live voice model. Set GEMINI_LIVE_MODEL on the server.");
  return (foundModel = match);
}

// ---- Relay ----

const startMessage = z.object({
  type: z.literal("start"),
  instruction: z.string().max(20_000),
  declarations: z
    .array(z.object({ name: z.string().max(64), description: z.string().max(1000), parameters: z.record(z.string(), z.unknown()).optional() }))
    .max(80),
  resumeHandle: z.string().max(4000).optional(),
});

/** A photo the user shows during the conversation, already shrunk by the app. */
const imageMessage = z.object({ data: z.string().min(100).max(950_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) });
const PHOTO_SETTLE_MS = 1500;
const PHOTO_NOTE =
  "[App] The user just shared this photo. Say in a sentence what it is, then offer the ways its details could be added to RMS using your tools, with show_options. Change nothing until they choose.";

/** The same rules as the rest of the API: the signed-in owner, a live subscription, the feature on. */
async function authorise(token: string) {
  let userId: number;
  let shop: number | null = null;
  try {
    const payload = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
    userId = Number(payload.sub);
    shop = typeof payload.shop === "number" ? payload.shop : null;
  } catch {
    throw new HttpError(401, "Your session has expired. Sign in again.");
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user?.isActive || !user.restaurantId || user.role !== "owner") {
    throw new HttpError(403, "The voice assistant is for the restaurant's owner");
  }
  // An owner working in another of their shops talks about that shop.
  const restaurantId = shop && (await ownerShopIds(user.id, user.restaurantId)).includes(shop) ? shop : user.restaurantId;
  await assertRestaurantAccess(restaurantId);
  if (!(await enabledFeatures(restaurantId)).assistant) throw new HttpError(403, "The voice assistant is switched off for this restaurant.");
  return { userId, restaurantId };
}

function converse(client: WebSocket, token: string) {
  const who = authorise(token);
  who.catch(() => undefined); // reported when the conversation starts
  const startedAt = Date.now();
  const used = { turns: 0, textIn: 0, audioIn: 0, imageIn: 0, textOut: 0, audioOut: 0, thought: 0, cost: 0 };
  let gemini: Session | null = null;
  let pricing: Pricing;
  let record: number | null = null;
  let starting = false;
  let over = false;
  let idle: NodeJS.Timeout | undefined;
  let longest: NodeJS.Timeout | undefined;
  let saving: Promise<unknown> = Promise.resolve();

  const send = (payload: unknown) => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(payload));
  };

  /** Writes the running totals, one write at a time so a later one is never overtaken. */
  const save = (ended = false) => {
    if (record === null) return;
    const values = {
      turns: used.turns,
      textInTokens: used.textIn,
      audioInTokens: used.audioIn,
      imageInTokens: used.imageIn,
      textOutTokens: used.textOut,
      audioOutTokens: used.audioOut,
      thoughtTokens: used.thought,
      costMicroUsd: used.cost,
      seconds: Math.round((Date.now() - startedAt) / 1000),
      ...(ended ? { endedAt: new Date() } : {}),
    };
    const id = record;
    saving = saving
      .then(() => db.update(voiceSessions).set(values).where(eq(voiceSessions.id, id)))
      .catch((err) => console.error("Couldn't record voice usage", err));
  };

  /** `reason` is told to the app; `final` stops it reconnecting. */
  const end = (reason: string | null, final = true) => {
    if (over) return;
    over = true;
    clearTimeout(idle);
    clearTimeout(longest);
    if (reason !== null) send({ type: "closed", reason, final });
    client.close();
    gemini?.close();
    save(true);
  };

  const stillTalking = () => {
    clearTimeout(idle);
    idle = setTimeout(() => end("Ended after a minute and a half without anyone speaking, to save cost."), IDLE_MS);
  };

  function fromGemini(message: LiveServerMessage) {
    if (message.usageMetadata) {
      const tokens = tokensOf(message.usageMetadata);
      used.turns++;
      for (const key of ["textIn", "audioIn", "imageIn", "textOut", "audioOut", "thought"] as const) used[key] += tokens[key];
      used.cost += costMicroUsd(tokens, pricing);
      save();
    }
    if (message.serverContent?.inputTranscription || message.serverContent?.outputTranscription || message.toolCall) stillTalking();
    send({ type: "gemini", message });
  }

  async function start(raw: unknown) {
    const user = await who;
    const options = startMessage.parse(raw);
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new HttpError(503, "The voice assistant isn't set up yet: add GEMINI_API_KEY on the server.");
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
    const model = await liveModel(ai);
    pricing = await currentPricing();
    const session = await ai.live.connect({
      model,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: { parts: [{ text: options.instruction }] },
        tools: [
          {
            functionDeclarations: options.declarations.map((d) => ({
              name: d.name,
              description: d.description,
              parametersJsonSchema: d.parameters,
              // Wait for each result before talking on, so the reply is about what really happened.
              ...(model.startsWith("gemini-3.1") ? {} : { behavior: Behavior.BLOCKING }),
            })),
          },
        ],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        sessionResumption: options.resumeHandle ? { handle: options.resumeHandle } : {},
        contextWindowCompression: { slidingWindow: {} },
        // Enough detail to read the small print on a bill.
        mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
      },
      callbacks: {
        onmessage: fromGemini,
        onerror: (e) => console.error("Gemini voice error", e.message),
        onclose: (e) => end(e.reason || "Gemini ended the connection", false),
      },
    });
    if (over) return session.close();
    gemini = session;
    const [row] = await db
      .insert(voiceSessions)
      .values({ restaurantId: user.restaurantId, userId: user.userId, model, usdInr: pricing.usdInr, marginPercent: pricing.marginPercent })
      .returning({ id: voiceSessions.id });
    record = row!.id;
    if (over) return save(true);
    stillTalking();
    longest = setTimeout(() => end("Conversations end after 30 minutes. Start again to carry on."), LONGEST_MS);
    send({ type: "ready" });
  }

  client.on("message", (data) => {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(String(data));
    } catch {
      return;
    }
    if (message.type === "start" && !starting) {
      starting = true;
      start(message).catch((err) => {
        if (!(err instanceof HttpError)) console.error("Voice session failed", err);
        send({ type: "error", message: err instanceof HttpError ? err.message : "Couldn't reach Gemini. Check the server's key and connection." });
        end(null);
      });
      return;
    }
    if (!gemini || over) return;
    try {
      if (message.type === "audio") gemini.sendRealtimeInput({ audio: { data: String(message.data), mimeType: "audio/pcm;rate=16000" } });
      else if (message.type === "image") {
        const picture = imageMessage.parse(message);
        stillTalking();
        gemini.sendRealtimeInput({ video: { data: picture.data, mimeType: "image/jpeg" } });
        // The words follow once the picture has been taken in: sent together, they're answered without it.
        setTimeout(() => !over && gemini?.sendRealtimeInput({ text: PHOTO_NOTE }), PHOTO_SETTLE_MS);
      } else if (message.type === "text") {
        stillTalking();
        gemini.sendRealtimeInput({ text: String(message.text) });
      } else if (message.type === "toolResponse" && Array.isArray(message.responses)) {
        stillTalking();
        gemini.sendToolResponse({ functionResponses: message.responses });
      }
    } catch (err) {
      console.error("Couldn't pass a message to Gemini", err);
    }
  });
  client.on("close", () => end(null));
  client.on("error", (err) => console.error("Voice socket error", err));
}

export function attachVoiceRelay(server: Server) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1_000_000 });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== VOICE_PATH) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, (client) => converse(client, url.searchParams.get("token") ?? ""));
  });
}
