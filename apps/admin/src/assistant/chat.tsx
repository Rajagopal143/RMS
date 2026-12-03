/**
 * The conversation, floating over the page like WhatsApp messages: no window, no background.
 * Only the newest three messages show; older ones are a scroll away.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import type { Plan } from "./tools";

export interface Line {
  id: number;
  who: "you" | "assistant" | "app";
  text: string;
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

const clock = (at: number) => new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export function FloatingChat({
  lines,
  pending,
  onConfirm,
  onCancel,
}: {
  lines: Line[];
  pending: Pending[];
  onConfirm: (p: Pending, password?: string) => void;
  onCancel: (p: Pending) => void;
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
  }, [lines, pending]);

  return (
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
              "pointer-events-auto max-w-[90%] shrink-0 self-center rounded-lg bg-white/95 px-3 py-1 text-center text-xs shadow-md",
              l.text.startsWith("✓") ? "text-basil" : l.text.startsWith("✗") ? "text-chili" : "text-ink/70",
            )}
          >
            {l.text}
          </p>
        ) : (
          <Bubble key={l.id} mine={l.who === "you"}>
            <span className="whitespace-pre-wrap break-words">{l.text.trim()}</span>
            <span className="float-right ml-2 mt-1.5 text-[10px] leading-none text-black/45">{clock(l.at)}</span>
          </Bubble>
        ),
      )}
      {pending.map((p) => (
        <ConfirmBubble key={p.id} item={p} onConfirm={onConfirm} onCancel={onCancel} />
      ))}
    </div>
  );
}

/** A WhatsApp-style bubble: mine are green on the right, the assistant's white on the left, each with a tail. */
function Bubble({ mine, children }: { mine: boolean; children: ReactNode }) {
  return (
    <div
      data-message
      className={cn(
        "pointer-events-auto relative max-w-[85%] shrink-0 rounded-lg px-2.5 py-1.5 text-sm leading-snug text-[#111b21] shadow-md",
        mine ? "mr-1.5 self-end rounded-tr-none bg-[#d9fdd3]" : "ml-1.5 self-start rounded-tl-none bg-white",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-0 size-2",
          mine ? "-right-1.5 bg-[#d9fdd3] [clip-path:polygon(0_0,100%_0,0_100%)]" : "-left-1.5 bg-white [clip-path:polygon(0_0,100%_0,100%_100%)]",
        )}
      />
      <span className="sr-only">{mine ? "You: " : "Assistant: "}</span>
      {children}
    </div>
  );
}

function ConfirmBubble({ item, onConfirm, onCancel }: { item: Pending; onConfirm: (p: Pending, password?: string) => void; onCancel: (p: Pending) => void }) {
  const [password, setPassword] = useState("");
  return (
    <form
      className="pointer-events-auto ml-1.5 w-[85%] shrink-0 self-start overflow-hidden rounded-lg rounded-tl-none bg-white text-sm text-[#111b21] shadow-lg"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(item, item.plan.needsPassword ? password : undefined);
      }}
    >
      <div className="px-2.5 py-2">
        <p>{item.plan.summary}</p>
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
        {!item.needsTap && <p className="mt-1 text-xs text-black/45">Say “yes”, or tap Confirm</p>}
      </div>
      <div className="grid grid-cols-2 divide-x border-t font-semibold">
        <button type="button" className="py-2 text-chili hover:bg-black/5" onClick={() => onCancel(item)}>
          Cancel
        </button>
        <button className="flex items-center justify-center gap-1 py-2 text-basil hover:bg-black/5 disabled:opacity-40" disabled={item.plan.needsPassword && password.length < 6}>
          <Check className="size-4" /> Confirm
        </button>
      </div>
    </form>
  );
}
