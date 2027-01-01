import { useEffect, useRef, useState, type ReactNode } from "react";
import { BarChart3, BellRing, Check, ChefHat, Flame, MonitorSmartphone, ReceiptText, Send, ShoppingBag, Utensils, type LucideIcon } from "lucide-react";
import { useInView } from "motion/react";
import { motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { useCalm } from "../lib";

const Line = ({ a, b }: { a: string; b: ReactNode }) => (
  <span className="flex justify-between gap-2">
    <span className="truncate">{a}</span>
    <b className="font-semibold">{b}</b>
  </span>
);
const chip = "flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold";

const STEPS: { name: string; icon: LucideIcon; text: string; art: ReactNode }[] = [
  {
    name: "Order",
    icon: Utensils,
    text: "Table T5 asks for noodles and naan.",
    art: (
      <span className="grid gap-1.5">
        <Line a="Hakka Noodles" b="2" />
        <Line a="Butter Naan" b="4" />
      </span>
    ),
  },
  {
    name: "POS",
    icon: MonitorSmartphone,
    text: "The waiter sends it from a phone.",
    art: (
      <span className="grid gap-2">
        <Line a="Total" b="₹620" />
        <span className={cn(chip, "bg-brand text-white")}>
          <Send className="size-3.5" /> Send
        </span>
      </span>
    ),
  },
  {
    name: "Kitchen",
    icon: ChefHat,
    text: "Each food goes to its own cook.",
    art: (
      <span className="grid gap-2">
        <span className={cn(chip, "bg-warning-soft text-warning-ink")}>
          <Flame className="size-3.5" /> Noodles
        </span>
        <span className={cn(chip, "bg-success-soft text-success-ink")}>
          <Check className="size-3.5" /> Naan
        </span>
      </span>
    ),
  },
  {
    name: "Packing or waiter",
    icon: ShoppingBag,
    text: "Carried to the table, or checked and bagged.",
    art: (
      <span className={cn(chip, "bg-success-ink text-white")}>
        <BellRing className="size-3.5" /> Ready to serve
      </span>
    ),
  },
  {
    name: "Billing",
    icon: ReceiptText,
    text: "Paid by cash, UPI or card, and printed.",
    art: (
      <span className="grid gap-1.5">
        <Line a="Paid by UPI" b="₹620" />
        <span className="border-t border-dashed border-input pt-1.5 text-quiet">T5 is free</span>
      </span>
    ),
  },
  {
    name: "Analytics",
    icon: BarChart3,
    text: "The sale is in your numbers right away.",
    art: (
      <span aria-hidden className="flex h-14 items-end gap-1.5">
        {[38, 55, 46, 70, 62, 100].map((h, i) => (
          <span key={i} className={cn("flex-1 rounded-t-md", i === 5 ? "bg-brand" : "bg-sky/40")} style={{ height: `${h}%` }} />
        ))}
      </span>
    ),
  },
];

/** One order travelling through six glass cards. It moves on by itself, or to any card pressed. */
export function Workflow() {
  const box = useRef<HTMLOListElement>(null);
  const seen = useInView(box, { amount: 0.3 });
  const calm = useCalm();
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const moving = seen && !calm && !held;

  useEffect(() => {
    if (!moving) return;
    const t = setTimeout(() => setAt((at + 1) % STEPS.length), at === STEPS.length - 1 ? 3200 : 1900);
    return () => clearTimeout(t);
  }, [at, moving]);

  const reach = at / (STEPS.length - 1);
  return (
    <div id="how" className="px-3 sm:px-6">
      <section className="wash-lavender relative isolate mx-auto max-w-[96rem] overflow-hidden rounded-[2rem] px-4 py-16 sm:rounded-[2.5rem] sm:px-10 sm:py-24">
        <div className="mx-auto max-w-[84rem]">
          <h2 className="title mx-auto max-w-3xl text-center">Follow one order through FOODY</h2>

          <ol ref={box} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} className="relative mt-14 grid gap-3 md:grid-cols-3 md:gap-5 lg:mt-16 lg:grid-cols-6 lg:gap-6 lg:pb-16">
            {/* The path runs behind the cards, dipping with them. */}
            <svg aria-hidden viewBox="0 0 1200 300" preserveAspectRatio="none" className="absolute inset-0 -z-10 size-full max-lg:hidden">
              <path d={PATH} fill="none" stroke="#fff" strokeWidth="10" vectorEffect="non-scaling-stroke" />
              <motion.path d={PATH} fill="none" stroke="var(--color-sky)" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" initial={false} animate={{ pathLength: calm ? 1 : Math.max(reach, 0.001) }} transition={{ duration: 0.9 }} />
            </svg>
            <span aria-hidden className="absolute top-8 bottom-8 left-[2.4rem] -z-10 w-1 rounded-full bg-white md:hidden">
              <motion.span className="block size-full origin-top rounded-full bg-sky" initial={false} animate={{ scaleY: calm ? 1 : reach }} transition={{ duration: 0.9 }} />
            </span>
            {STEPS.map((s, i) => {
              const on = i === at && !calm;
              return (
                <li key={s.name} className={cn(i % 2 === 1 && "lg:translate-y-16")}>
                  <button
                    onClick={() => setAt(i)}
                    aria-current={on ? "step" : undefined}
                    className={cn(
                      "frost grid h-full w-full grid-cols-[2.75rem_1fr] items-start gap-x-4 rounded-[1.5rem] p-4 text-left transition-[background-color,box-shadow,transform] duration-500 md:block md:p-5",
                      on && "bg-white shadow-lift ring-2 ring-sky md:-translate-y-1.5",
                    )}
                  >
                    <span className={cn("grid size-11 place-items-center rounded-2xl transition-colors duration-500", i <= at || calm ? "bg-brand text-white" : "bg-ice text-brand")}>
                      <s.icon className="size-5" />
                    </span>
                    <span className="block">
                      <b className="block font-display text-lg leading-tight font-bold tracking-tight md:mt-4 lg:min-h-12 xl:min-h-0">{s.name}</b>
                      <span className="mt-1.5 block text-[0.9375rem] leading-snug text-pretty text-quiet md:min-h-16">{s.text}</span>
                      <span className="mt-3 block rounded-xl bg-white/80 p-3 text-[0.8125rem] max-md:hidden">{s.art}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </section>
    </div>
  );
}

/** Through the middle of each card: high, low, high, low. */
const PATH = "M100 110 C200 110 200 190 300 190 S400 110 500 110 S600 190 700 190 S800 110 900 110 S1000 190 1100 190";
