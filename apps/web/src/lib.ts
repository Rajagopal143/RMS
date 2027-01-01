import { useSyncExternalStore } from "react";
import { useReducedMotion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";

const never = () => () => {};
/** False while the prerendered page is being picked up, true from then on. */
export const useMounted = () => useSyncExternalStore(never, () => true, () => false);
/** Like useReducedMotion, but agrees with the prerendered page on first paint. */
export function useCalm() {
  const reduced = useReducedMotion();
  return useMounted() && !!reduced;
}

const CTA = {
  primary: "bg-brand text-white shadow-[0_10px_24px_-10px_rgb(22_78_133/0.7)] hover:bg-brand-deep hover:shadow-[0_16px_30px_-12px_rgb(22_78_133/0.75)]",
  glass: "frost text-ink hover:bg-white",
  plain: "border border-input bg-white text-ink hover:border-brand hover:text-brand",
};
export const ctaClass = (look: keyof typeof CTA = "primary", className?: string) =>
  cn(
    "group/cta inline-flex min-h-13 items-center justify-center gap-2 rounded-full px-7 font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] [&_svg]:size-4.5",
    CTA[look],
    className,
  );
