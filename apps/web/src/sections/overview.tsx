import { useRef } from "react";
import { useScroll, useTransform } from "motion/react";
import { motion } from "@workspace/ui/components/motion";
import { SeeIt, Shot } from "../components/bits";
import { SCREENS } from "../components/screens";
import type { FeatureId } from "../content";
import { useCalm } from "../lib";

/** Dashboard and reports, one sliding out from behind the other. */
export function Overview({ onFeature }: { onFeature: (id: FeatureId) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const calm = useCalm();
  const { scrollYProgress } = useScroll({ target: box, offset: ["start end", "end end"] });
  const back = useTransform(scrollYProgress, [0, 1], calm ? [0, 0] : [-70, 0]);
  const front = useTransform(scrollYProgress, [0, 1], calm ? [0, 0] : [70, 0]);
  return (
    <section className="wash-sky overflow-hidden px-5 pt-20 sm:px-8 sm:pt-28 lg:pt-36">
      <div className="mx-auto max-w-[80rem]">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
          <h2 className="title lg:col-span-7">Close the day knowing exactly how it went</h2>
          <div className="lg:col-span-5 lg:pl-10">
            <p className="max-w-md text-lg text-pretty text-quiet">Sales, spending and best sellers add themselves up while you serve.</p>
            <div className="flex flex-wrap gap-x-8">
              <SeeIt onClick={() => onFeature("dashboard")}>See the dashboard</SeeIt>
              <SeeIt onClick={() => onFeature("reports")}>See reports</SeeIt>
            </div>
          </div>
        </div>
        <div ref={box} className="relative mt-12 h-[26rem] sm:mt-16 sm:h-[34rem] lg:h-[40rem]">
          <motion.div style={{ x: back }} className="absolute top-0 right-0 w-[88%] sm:w-[64%]">
            <Shot screen={SCREENS.reports} className="frost-flat" />
          </motion.div>
          <motion.div style={{ x: front }} className="absolute top-32 left-0 w-full sm:top-28 sm:w-[70%]">
            <Shot screen={SCREENS.dashboard} crop="max-sm:aspect-[4/5] max-sm:object-left-top" />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
