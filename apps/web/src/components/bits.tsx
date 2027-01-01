import { useRef, type ComponentProps, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { useScroll, useTransform } from "motion/react";
import { motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { useCalm } from "../lib";
import type { Screen } from "./screens";

/** The FOODY wordmark. Its two O's are plates that overlap: what the floor and the kitchen share. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="FOODY" className={cn("inline-flex items-center font-display text-[1.65rem] leading-none font-extrabold tracking-[-0.02em] text-ink", className)}>
      <span aria-hidden>F</span>
      <svg aria-hidden viewBox="0 0 66 40" className="mx-[0.05em] h-[0.76em] w-auto">
        <circle cx="20" cy="20" r="20" className="fill-brand" />
        <circle cx="46" cy="20" r="20" className="fill-sky" fillOpacity="0.84" />
      </svg>
      <span aria-hidden>DY</span>
    </span>
  );
}

export function Section({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn("relative px-5 py-18 sm:px-8 sm:py-28 lg:py-36", className)}>
      <div className="mx-auto max-w-[80rem]">{children}</div>
    </section>
  );
}

/** A real product screen in a glass frame. `crop` picks a readable part of it for small layouts. */
export function Shot({ screen, crop, className, eager, children }: { screen: Screen; crop?: string; className?: string; eager?: boolean; children?: ReactNode }) {
  return (
    <div className={cn("frost rounded-[1.75rem] p-1.5 shadow-float sm:p-2.5", className)}>
      <img
        src={screen.src}
        alt={screen.alt}
        width={screen.size[0]}
        height={screen.size[1]}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={cn("h-auto w-full rounded-[1.4rem] sm:rounded-[1.2rem]", crop && `${crop} object-cover`)}
      />
      {children}
    </div>
  );
}

/** A photo that moves a little slower than the page behind its frame. */
export function Photo({ src, alt, size, className, imgClass, ...props }: { src: string; alt: string; size: [number, number]; imgClass?: string } & Omit<ComponentProps<"img">, "size">) {
  const box = useRef<HTMLDivElement>(null);
  const calm = useCalm();
  const { scrollYProgress } = useScroll({ target: box, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], calm ? ["0%", "0%"] : ["-4%", "4%"]);
  return (
    <div ref={box} className={cn("relative overflow-hidden rounded-[1.75rem] bg-ice", className)}>
      <motion.div style={{ y }} className="absolute -inset-y-[5%] inset-x-0">
        <img src={src} alt={alt} width={size[0]} height={size[1]} loading="lazy" decoding="async" {...props} className={cn("size-full object-cover", imgClass)} />
      </motion.div>
    </div>
  );
}

/** Opens the matching tab in the product showcase. */
export function SeeIt({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <a href="#features" onClick={onClick} className="group mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-brand">
      <span className="bg-[linear-gradient(currentColor,currentColor)] bg-[length:0_1.5px] bg-bottom-left bg-no-repeat pb-0.5 transition-[background-size] duration-300 group-hover:bg-[length:100%_1.5px]">{children}</span>
      <ArrowUpRight className="size-4.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
    </a>
  );
}
