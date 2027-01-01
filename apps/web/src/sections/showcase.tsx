import { useEffect, useRef, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { AnimatePresence, motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { Section, Shot } from "../components/bits";
import { FEATURE_LIST, type FeatureId } from "../content";

/** All twelve tools. The open tab is owned by the page so menus and links can set it. */
export function Showcase({ value, onChange }: { value: FeatureId; onChange: (id: FeatureId) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const index = FEATURE_LIST.findIndex((f) => f.id === value);
  const f = FEATURE_LIST[index]!;
  const phone = f.id === "waiter";

  // Keep the chosen tab in view on phones, without moving the page.
  useEffect(() => {
    const bar = list.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (bar && tab && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
  }, [value]);

  function onKey(e: KeyboardEvent) {
    const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: FEATURE_LIST.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = FEATURE_LIST[(to + FEATURE_LIST.length) % FEATURE_LIST.length]!;
    onChange(next.id);
    document.getElementById(`tab-${next.id}`)?.focus({ preventScroll: true });
  }

  return (
    <Section id="features" className="pt-0! sm:pt-0! lg:pt-0!">
      <h2 className="title mx-auto max-w-3xl text-center">Twelve tools that know about each other</h2>
      <p className="mx-auto mt-5 max-w-xl text-center text-lg text-pretty text-quiet">Pick one to see its real screen.</p>

      <div ref={list} role="tablist" aria-label="Product features" onKeyDown={onKey} className="scrollbar-none relative -mx-5 mt-10 flex gap-2 overflow-x-auto px-5 py-2 sm:-mx-8 sm:px-8 lg:mx-auto lg:max-w-[66rem] lg:flex-wrap lg:justify-center lg:overflow-visible">
        {FEATURE_LIST.map((x) => {
          const on = x.id === value;
          return (
            <button
              key={x.id}
              role="tab"
              id={`tab-${x.id}`}
              aria-selected={on}
              aria-controls="feature-panel"
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(x.id)}
              className={cn("relative flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4.5 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors", on ? "text-white" : "bg-white text-ink/80 shadow-card hover:text-brand")}
            >
              {on && <motion.span layoutId="feature-tab" className="absolute inset-0 rounded-full bg-brand" transition={{ duration: 0.35 }} />}
              <x.icon className="relative size-4.5" />
              <span className="relative">{x.name}</span>
            </button>
          );
        })}
      </div>

      <div id="feature-panel" role="tabpanel" aria-labelledby={`tab-${f.id}`} className="wash-sky relative mt-6 overflow-hidden rounded-[2rem] p-3 sm:mt-8 sm:rounded-[2.5rem] sm:p-8 lg:h-[43rem] lg:p-12">
        <svg aria-hidden viewBox="0 0 660 400" className="absolute -top-16 -right-24 w-[46rem] max-w-none opacity-70">
          <circle cx="200" cy="200" r="198" fill="none" stroke="#fff" strokeWidth="2" />
          <circle cx="460" cy="200" r="198" fill="none" stroke="#fff" strokeWidth="2" />
        </svg>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={f.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="relative h-full">
            <motion.div initial={{ x: 50, scale: 0.98 }} animate={{ x: 0, scale: 1 }} transition={{ duration: 0.55 }} className="flex items-center justify-center lg:absolute lg:inset-y-0 lg:right-0 lg:w-[76%]">
              {phone ? (
                <div className="flex w-full justify-center gap-6 pt-3 lg:pl-28">
                  <img src={f.screen.src} alt={f.screen.alt} width={f.screen.size[0]} height={f.screen.size[1]} loading="lazy" className="h-[30rem] w-auto rounded-[2.25rem] border-6 border-white shadow-float sm:h-[36rem]" />
                </div>
              ) : (
                <Shot screen={f.screen} className="frost-flat w-full" crop={f.screen.size[1] < 700 ? undefined : "max-sm:aspect-[4/3] max-sm:object-left-top"} />
              )}
            </motion.div>
            <motion.div initial={{ y: 30 }} animate={{ y: 0 }} transition={{ duration: 0.5, delay: 0.06 }} className="frost bg-white/90 relative z-10 rounded-[1.5rem] p-6 max-lg:-mt-10 max-lg:mx-2 sm:p-8 lg:absolute lg:bottom-0 lg:left-0 lg:w-[22.5rem]">
              <h3 className="subtitle">{f.title}</h3>
              <p className="mt-3 text-pretty text-quiet">{f.text}</p>
              <ul className="mt-5 space-y-2.5 border-t border-ink/10 pt-5">
                {f.more.map((m) => (
                  <li key={m} className="flex gap-2.5 text-[0.9375rem]">
                    <Check className="mt-0.5 size-4.5 shrink-0 text-success" strokeWidth={2.5} /> {m}
                  </li>
                ))}
              </ul>
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </div>
    </Section>
  );
}
