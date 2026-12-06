/**
 * The conversation, floating over the page on a soft, mostly clear white glass, in the RMS look:
 * turmeric for what you say, white paper for the replies, and a ticket for anything to confirm.
 * Only the newest three messages show; older ones are a scroll away.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import type { Plan } from "./tools";

export interface Line {
  id: number;
  who: "you" | "assistant" | "app";
  text: string;
  /** A photo the user shared, as a data URL. */
  photo?: string;
  /** When it was said, in milliseconds. */
  at: number;
  /** Still being transcribed. */
  open?: boolean;
}

export interface Pending {
  id: string;
  tool: string;
  plan: Plan;
  /** Only a tap on screen can confirm it. */
  needsTap: boolean;
  /** The assistant has spoken since this was proposed, so the user has had it read to them. */
  asked: boolean;
  /** The user has said something after being asked. */
  answered: boolean;
}

const VISIBLE = 3;

/** Two straight fades, one across and one down, kept only where they overlap: soft sides, square corners. */
const FADED_SIDES: CSSProperties = {
  maskImage: [
    "linear-gradient(to right, transparent, #000 3.5rem, #000 calc(100% - 1rem), transparent)",
    "linear-gradient(to bottom, transparent, #000 4rem, #000 calc(100% - 1.25rem), transparent)",
  ].join(", "),
  maskComposite: "intersect",
};

const clock = (at: number) => new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export function FloatingChat({
  lines,
  pending,
  choices,
  onConfirm,
  onCancel,
  onChoose,
}: {
  lines: Line[];
  pending: Pending[];
  /** Ways forward the assistant offered, to tap instead of saying. */
  choices: string[];
  onConfirm: (p: Pending, password?: string) => void;
  onCancel: (p: Pending) => void;
  onChoose: (choice: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  /** Stay at the newest message, unless the user has scrolled up to read older ones. */
  const follow = useRef(true);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // Make the window exactly tall enough for the newest three messages and whatever follows them.
    const messages = el.querySelectorAll<HTMLElement>("[data-message]");
    const first = messages.length > VISIBLE ? messages[messages.length - VISIBLE] : undefined;
    const from = el.scrollTop;
    el.style.maxHeight = "none";
    const height = first ? el.scrollHeight - first.offsetTop : el.scrollHeight;
    el.style.maxHeight = `min(${height}px, 65svh)`;
    el.scrollTop = follow.current ? el.scrollHeight : from;
  }, [lines, pending, choices]);

  // No glass before anything has been said.
  if (lines.length === 0 && pending.length === 0 && choices.length === 0) return null;

  return (
    <div className="relative w-full">
      {/* The glass: 80% clear. It has no outline and no rounded shape; each straight side just fades out. */}
      <div aria-hidden className="pointer-events-none absolute -bottom-3 -left-12 -right-2 -top-14 bg-white/20 backdrop-blur-md" style={FADED_SIDES} />
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
        role="log"
        aria-label="Conversation"
        // The empty space lets clicks through to the page; only the messages themselves catch them.
        className="pointer-events-none relative flex w-full flex-col gap-1.5 overflow-y-auto overscroll-contain px-2 py-1 [scrollbar-width:none]"
      >
        {lines.map((l) =>
          l.who === "app" ? (
            <p
              key={l.id}
              className={cn(
                "pointer-events-auto max-w-[92%] shrink-0 self-center rounded-md px-3 py-1 text-center text-xs font-medium",
                l.text.startsWith("✓") ? "bg-basil text-white" : l.text.startsWith("✗") ? "bg-chili text-white" : "bg-ink text-white/85",
              )}
            >
              {l.text}
            </p>
          ) : (
            <Bubble key={l.id} mine={l.who === "you"}>
              {/* A fixed size, so the window can be measured before the picture has loaded. */}
              {l.photo && <img src={l.photo} alt="Photo you shared" className="mb-1 block h-36 w-48 max-w-full rounded-md bg-black/5 object-contain" />}
              <span className="whitespace-pre-wrap break-words">{l.text.trim()}</span>
              <span className="tabular mt-1 block text-right text-[10px] leading-none text-ink/55">{clock(l.at)}</span>
            </Bubble>
          ),
        )}
        {pending.map((p) => (
          <ConfirmBubble key={p.id} item={p} onConfirm={onConfirm} onCancel={onCancel} />
        ))}
        {choices.length > 0 && (
          <div role="group" aria-label="Choose one" className="pointer-events-auto ml-1.5 flex w-[85%] shrink-0 flex-col gap-1">
            {choices.map((c) => (
              <button key={c} onClick={() => onChoose(c)} className="flex items-center justify-between gap-2 rounded-md border border-turmeric bg-ink px-3 py-2 text-left text-sm font-medium text-white hover:bg-turmeric hover:text-ink">
                {c}
                <ArrowRight aria-hidden className="size-4 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Yours in turmeric on the right; the assistant's on ticket paper on the left, edged in turmeric. */
function Bubble({ mine, children }: { mine: boolean; children: ReactNode }) {
  return (
    <div
      data-message
      className={cn(
        "pointer-events-auto max-w-[85%] shrink-0 rounded-md px-3 py-1.5 text-sm leading-snug text-ink shadow-sm",
        // The reply's paper needs an edge to stand out from the white glass.
        mine ? "self-end bg-turmeric" : "self-start border border-l-4 border-border border-l-turmeric bg-ticket",
      )}
    >
      <span className="sr-only">{mine ? "You: " : "Assistant: "}</span>
      {children}
    </div>
  );
}

function ConfirmBubble({ item, onConfirm, onCancel }: { item: Pending; onConfirm: (p: Pending, password?: string) => void; onCancel: (p: Pending) => void }) {
  const [password, setPassword] = useState("");
  return (
    <form
      // The RMS ticket: nothing is saved until it's confirmed.
      className="ticket pointer-events-auto w-[92%] shrink-0 self-start text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(item, item.plan.needsPassword ? password : undefined);
      }}
    >
      <div className="px-3 py-2">
        {/* A list of many records scrolls, so every line can be checked before confirming. */}
        <p className="max-h-48 overflow-y-auto whitespace-pre-line break-words">{item.plan.summary}</p>
        {item.plan.needsPassword && (
          <Input
            type="password"
            autoComplete="new-password"
            className="mt-2 bg-white"
            placeholder="Password for this login (6+ characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label="New login password"
          />
        )}
        {!item.needsTap && <p className="mt-1 text-xs text-muted-foreground">Say “yes”, or tap Confirm</p>}
      </div>
      <hr className="ticket-rule mx-3" />
      <div className="grid grid-cols-2 gap-2 p-2 font-sans font-semibold">
        <button type="button" className="rounded-md border py-2 text-chili hover:bg-muted" onClick={() => onCancel(item)}>
          Cancel
        </button>
        <button className="flex items-center justify-center gap-1 rounded-md bg-basil py-2 text-white hover:brightness-110 disabled:opacity-40" disabled={item.plan.needsPassword && password.length < 6}>
          <Check className="size-4" /> Confirm
        </button>
      </div>
    </form>
  );
}
