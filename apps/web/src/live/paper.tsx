import { motion } from "@workspace/ui/components/motion";
import { buildBill, type PrintDocument } from "@workspace/shared";
import { cn } from "@workspace/ui/lib/utils";
import { useMounted } from "../lib";
import { RESTAURANT, SAMPLE } from "./demo";

/** Draws the exact document FOODY sends to a printer. */
function Paper({ doc, accent, delay }: { doc: PrintDocument; accent: string; delay: number }) {
  return (
    <div>
      <div className="relative z-10 h-4 rounded-md bg-ink shadow-card" />
      {/* Watched on the slot, since the paper itself starts hidden above it. */}
      <motion.div initial="in" whileInView="out" viewport={{ once: true }} className="mx-2.5 overflow-hidden pb-4">
        <motion.div
          variants={{ in: { y: "-100%" }, out: { y: 0 } }}
          transition={{ duration: 1.1, delay, ease: "linear" }}
          className="ticket rounded-none! px-4 pt-4 font-mono text-[12.5px] leading-5"
          style={{ ["--ticket-accent" as string]: accent }}
        >
          {doc.lines.map((l, i) =>
            l.kind === "divider" ? (
              <hr key={i} className="ticket-rule my-1.5" />
            ) : l.kind === "row" ? (
              <p key={i} className={cn("flex justify-between gap-3", l.bold && "font-bold")}>
                <span className="min-w-0 break-words">{l.left}</span>
                <span className="shrink-0">{l.right}</span>
              </p>
            ) : l.kind === "text" ? (
              <p key={i} className={cn("break-words", l.align === "center" && "text-center", l.bold && "font-bold", l.large && "text-base")}>
                {l.text}
              </p>
            ) : null,
          )}
        </motion.div>
      </motion.div>
    </div>
  );
}

/** The bill for the demo restaurant's sample order. */
export function Bill() {
  // Times are written in the visitor's own timezone, so this waits for their browser.
  return useMounted() ? <Paper doc={buildBill(SAMPLE, { ...RESTAURANT })} accent="var(--color-brand)" delay={0.1} /> : null;
}
