import { useRef, type ReactNode } from "react";
import { ArrowRight, BellRing, ChefHat, CircleCheck } from "lucide-react";
import { useScroll, useTransform } from "motion/react";
import { motion } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import photo from "../assets/photos/hero.webp";
import photoSmall from "../assets/photos/hero-small.webp";
import { DemoButton } from "../components/demo";
import { Shot } from "../components/bits";
import { SCREENS } from "../components/screens";
import { ctaClass, useCalm } from "../lib";

/** A glass card that settles in after the dashboard, then drifts. */
function Floating({ at, className, late, children }: { at: number; className: string; late?: boolean; children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 26, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.7, delay: at }} className={cn("sm:absolute", className)}>
      <div className={cn("frost frost-strong drift rounded-[1.25rem] p-4", late && "drift-late")}>{children}</div>
    </motion.div>
  );
}

const icon = "grid size-10 shrink-0 place-items-center rounded-xl";

export function Hero() {
  const box = useRef<HTMLDivElement>(null);
  const calm = useCalm();
  const { scrollYProgress } = useScroll({ target: box, offset: ["start end", "end start"] });
  const photoY = useTransform(scrollYProgress, [0, 1], calm ? ["0%", "0%"] : ["-5%", "5%"]);

  return (
    <section id="top" className="relative isolate overflow-hidden px-3 pt-28 pb-16 sm:px-6 sm:pt-30">
      <div aria-hidden className="wash-sky absolute inset-0 -z-20" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-20 h-80 bg-linear-to-b from-transparent to-ground" />
      {/* The two plates of the logo, out of focus. */}
      <svg aria-hidden viewBox="0 0 1000 600" className="absolute top-10 left-1/2 -z-10 w-[86rem] max-w-none -translate-x-1/2 opacity-60">
        <circle cx="390" cy="300" r="280" fill="none" stroke="#fff" strokeWidth="2" />
        <circle cx="610" cy="300" r="280" fill="none" stroke="#fff" strokeWidth="2" />
        <path d="M500 42.500a280 280 0 0 1 0 515a280 280 0 0 1 0-515Z" fill="#fff" fillOpacity=".45" />
      </svg>

      <div className="mx-auto max-w-5xl px-2 text-center">
        <h1 className="display">
          <span className="inline-block">Your Restaurant.</span> <span className="inline-block">Your Rules.</span>{" "}
          <span className="block bg-linear-to-r from-brand to-[#2388c9] bg-clip-text pb-[0.08em] text-transparent">One Smarter Platform.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-3xl text-[1.0625rem] leading-relaxed text-pretty text-quiet sm:text-lg">
          Manage your restaurant operations effortlessly with FOODY. From billing and orders to kitchen coordination and business insights, everything works together.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <DemoButton />
          <a href="#features" className={ctaClass("glass")}>
            Explore FOODY <ArrowRight className="transition-transform duration-200 group-hover/cta:translate-x-1" />
          </a>
        </div>
      </div>

      <div ref={box} role="group" aria-label="FOODY screens from a demo restaurant" className="relative mx-auto mt-10 max-w-[88rem]">
        <div className="relative h-[21rem] overflow-hidden rounded-[2rem] shadow-float sm:h-[34rem] sm:rounded-[2.5rem] lg:h-[46rem]">
          <motion.picture style={{ y: photoY }} className="absolute -inset-y-[6%] inset-x-0 block">
            <source media="(max-width: 639px)" srcSet={photoSmall} />
            <img src={photo} alt="A warm, elegant dining room with tables laid for dinner" width={1700} height={960} fetchPriority="high" className="size-full object-cover" />
          </motion.picture>
          <div aria-hidden className="absolute inset-0 bg-linear-to-b from-white/35 via-white/5 to-white/25" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.15 }}
          className="relative z-10 mx-4 -mt-52 sm:absolute sm:inset-x-[13%] sm:top-10 sm:m-0 lg:inset-x-[17%] lg:top-12"
        >
          <Shot screen={SCREENS.dashboard} eager crop="max-sm:aspect-[5/6] max-sm:object-left-top" />
        </motion.div>

        <div className="relative z-20 max-sm:mx-4 max-sm:mt-3 max-sm:grid max-sm:grid-cols-2 max-sm:gap-3 sm:absolute sm:inset-0">
          <Floating at={0.7} className="top-[19%] left-[1.5%] w-53 max-lg:hidden">
            <p className="flex items-center gap-3">
              <span className={cn(icon, "bg-ice text-brand")}>
                <ChefHat className="size-5" />
              </span>
              <span>
                <b className="block font-display">Table T5</b>
                <span className="text-sm text-quiet">New order, 6 items</span>
              </span>
            </p>
            <ul className="mt-3 space-y-1.5 border-t border-ink/10 pt-3 text-sm">
              <li className="flex justify-between">
                Hakka Noodles <b className="font-semibold">2</b>
              </li>
              <li className="flex justify-between">
                Butter Naan <b className="font-semibold">4</b>
              </li>
            </ul>
          </Floating>

          <Floating at={0.95} late className="right-[1.5%] bottom-[43%] sm:w-53 sm:max-lg:top-4 sm:max-lg:right-3 sm:max-lg:bottom-auto">
            <p className="flex items-center gap-3 max-sm:block">
              <span className={cn(icon, "bg-success-soft text-success-ink max-sm:mb-3")}>
                <BellRing className="size-5" />
              </span>
              <span>
                <b className="block font-display">Ready to serve</b>
                <span className="text-sm text-quiet">Table T5, 4 seats</span>
              </span>
            </p>
          </Floating>

          <Floating at={1.2} className="bottom-[9%] left-[1.5%] sm:w-53 sm:max-lg:left-3">
            <p className="flex items-center gap-2 text-sm font-medium text-success-ink">
              <CircleCheck className="size-4.5" /> Paid by UPI
            </p>
            <p className="tabular mt-1 font-display text-3xl font-bold tracking-tight">₹620</p>
            <p className="mt-1 text-sm text-quiet">Table T5 is free again</p>
          </Floating>

          <Floating at={1.4} late className="right-[1.5%] bottom-[7%] w-53 max-lg:hidden">
            <p className="flex items-baseline justify-between">
              <b className="font-display">Tables in use</b>
              <span className="text-sm text-quiet">4 of 8</span>
            </p>
            <div aria-hidden className="mt-3 grid grid-cols-4 gap-1.5 text-center text-xs font-semibold">
              {["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"].map((t) => (
                <span key={t} className={cn("rounded-lg py-2", { T2: "bg-success-soft text-success-ink", T4: "bg-brand text-white", T5: "bg-success-soft text-success-ink", T7: "bg-warning-soft text-warning-ink" }[t] ?? "bg-white text-quiet")}>
                  {t}
                </span>
              ))}
            </div>
          </Floating>
        </div>
      </div>
      <p className="mt-6 text-center text-sm text-quiet">Screens show a demo restaurant.</p>
    </section>
  );
}
