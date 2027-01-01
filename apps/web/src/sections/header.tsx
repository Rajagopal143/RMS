import { useEffect, useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "@workspace/ui/components/motion";
import { NavigationMenu, NavigationMenuContent, NavigationMenuItem, NavigationMenuLink, NavigationMenuList, NavigationMenuTrigger } from "@workspace/ui/components/navigation-menu";
import { cn } from "@workspace/ui/lib/utils";
import { Wordmark } from "../components/bits";
import { DemoButton } from "../components/demo";
import { FEATURE_LIST, type FeatureId } from "../content";
import { site } from "../site";
import { SOLUTIONS, type SolutionId } from "../solutions";

export interface Openers {
  onFeature?: (id: FeatureId) => void;
  onSolution?: (id: SolutionId) => void;
}

const LINKS = [
  { label: "Features", href: "#features", menu: "features" },
  { label: "Solutions", href: "#solutions", menu: "solutions" },
  { label: "How it works", href: "#how" },
  { label: "Pricing", href: "#pricing" },
  { label: "About", href: "#about" },
  { label: "Contact", href: "#contact" },
] as const;
const item = "flex min-h-11 items-center rounded-full px-4 text-[0.9375rem] font-medium text-ink/80 transition-colors hover:bg-white/80 hover:text-brand";

/** `base` is "" on the home page and "/" on the others, so section links work from everywhere. */
export function Header({ base = "", onFeature, onSolution }: { base?: string } & Openers) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const wide = window.matchMedia("(min-width: 64rem)");
    const onWide = () => wide.matches && setOpen(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header className="fixed inset-x-0 top-3 z-40 px-3 sm:top-4 sm:px-6">
      <div className="frost relative z-10 mx-auto flex h-16 max-w-[80rem] items-center gap-2 rounded-full pr-2.5 pl-6">
        <a href={`${base}#top`} className="flex min-h-11 items-center rounded-lg" aria-label="FOODY home">
          <Wordmark />
        </a>

        <NavigationMenu aria-label="Main" className="mx-auto hidden lg:flex [&_[data-slot=navigation-menu-viewport]]:mt-4 [&_[data-slot=navigation-menu-viewport]]:rounded-[1.5rem] [&_[data-slot=navigation-menu-viewport]]:border-0 [&_[data-slot=navigation-menu-viewport]]:shadow-float">
          <NavigationMenuList className="gap-0">
            {LINKS.map((l) => (
              <NavigationMenuItem key={l.label}>
                {"menu" in l ? (
                  <>
                    <NavigationMenuTrigger className={cn(item, "h-11 bg-transparent focus:bg-white/80 focus:text-brand data-[state=open]:bg-white data-[state=open]:text-brand data-[state=open]:hover:bg-white data-[state=open]:focus:bg-white")}>{l.label}</NavigationMenuTrigger>
                    <NavigationMenuContent className="p-3">
                      {l.menu === "features" ? (
                        <ul className="grid w-[50rem] grid-cols-3 gap-1">
                          {FEATURE_LIST.map((f) => (
                            <li key={f.id}>
                              <NavigationMenuLink asChild className="rounded-2xl p-3 hover:bg-ice focus:bg-ice">
                                <a href={`${base}#features`} onClick={() => onFeature?.(f.id)} className="flex flex-row items-center gap-3">
                                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ice text-brand">
                                    <f.icon className="size-5 text-brand" />
                                  </span>
                                  <span>
                                    <span className="block font-semibold text-ink">{f.name}</span>
                                    <span className="block text-[0.8125rem] leading-snug text-quiet">{f.hint}</span>
                                  </span>
                                </a>
                              </NavigationMenuLink>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <ul className="grid w-[44rem] grid-cols-2 gap-1">
                          {SOLUTIONS.map((s) => (
                            <li key={s.id}>
                              <NavigationMenuLink asChild className="rounded-2xl p-2.5 hover:bg-ice focus:bg-ice">
                                <a href={`${base}#solutions`} onClick={() => onSolution?.(s.id)} className="flex flex-row items-center gap-3.5">
                                  <img src={s.photo} alt="" width={64} height={48} loading="lazy" className="h-12 w-16 shrink-0 rounded-xl object-cover" />
                                  <span>
                                    <span className="block font-semibold text-ink">{s.name}</span>
                                    <span className="block text-[0.8125rem] leading-snug text-quiet">{s.hint}</span>
                                  </span>
                                </a>
                              </NavigationMenuLink>
                            </li>
                          ))}
                        </ul>
                      )}
                    </NavigationMenuContent>
                  </>
                ) : (
                  <NavigationMenuLink asChild className={cn(item, "flex-row focus:bg-white/80 focus:text-brand")}>
                    <a href={base + l.href}>{l.label}</a>
                  </NavigationMenuLink>
                )}
              </NavigationMenuItem>
            ))}
          </NavigationMenuList>
        </NavigationMenu>

        <div className="flex items-center gap-1 max-lg:ml-auto">
          <a href={site.loginUrl} className={cn(item, "max-sm:hidden")}>
            Login
          </a>
          <DemoButton className="min-h-11 px-5 text-[0.9375rem] hover:translate-y-0 max-[26rem]:hidden" />
          <button
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            className="grid size-11 place-items-center rounded-full text-ink hover:bg-white lg:hidden"
          >
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div key="shade" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} className="fixed inset-0 bg-ink/25 backdrop-blur-sm lg:hidden" />
        )}
        {open && (
          <motion.nav
            key="menu"
            id="mobile-menu"
            aria-label="Main"
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.98 }}
            transition={{ duration: 0.24 }}
            className="absolute inset-x-3 top-[4.75rem] z-10 max-h-[calc(100dvh-6.5rem)] origin-top overflow-y-auto overscroll-contain rounded-[1.75rem] bg-white p-5 shadow-float sm:inset-x-6 lg:hidden"
          >
            <ul className="divide-y divide-line">
              {LINKS.map((l) => (
                <li key={l.label}>
                  {"menu" in l ? (
                    <>
                      <button aria-expanded={group === l.label} onClick={() => setGroup(group === l.label ? null : l.label)} className="flex min-h-14 w-full items-center justify-between px-1 text-left font-display text-lg font-bold">
                        {l.label} <ChevronDown className={cn("size-5 text-quiet transition-transform", group === l.label && "rotate-180")} />
                      </button>
                      {group === l.label && (
                        <ul className="grid grid-cols-2 gap-2 pb-4">
                          {l.menu === "features"
                            ? FEATURE_LIST.map((f) => (
                                <li key={f.id}>
                                  <a href={`${base}#features`} onClick={() => (setOpen(false), onFeature?.(f.id))} className="flex min-h-12 items-center gap-2.5 rounded-2xl bg-ground px-3 text-[0.9375rem] font-medium">
                                    <f.icon className="size-4.5 shrink-0 text-brand" /> {f.name}
                                  </a>
                                </li>
                              ))
                            : SOLUTIONS.map((s) => (
                                <li key={s.id}>
                                  <a href={`${base}#solutions`} onClick={() => (setOpen(false), onSolution?.(s.id))} className="flex min-h-12 items-center gap-2.5 rounded-2xl bg-ground p-1.5 pr-2 text-[0.9375rem] leading-tight font-medium">
                                    <img src={s.photo} alt="" width={40} height={40} className="size-10 shrink-0 rounded-xl object-cover" /> {s.name}
                                  </a>
                                </li>
                              ))}
                        </ul>
                      )}
                    </>
                  ) : (
                    <a href={base + l.href} onClick={() => setOpen(false)} className="flex min-h-14 items-center px-1 font-display text-lg font-bold">
                      {l.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              <DemoButton />
              <a href={site.loginUrl} className="inline-flex min-h-13 items-center justify-center rounded-full border border-input font-semibold">
                Login
              </a>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
