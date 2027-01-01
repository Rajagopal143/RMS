import { useRef } from "react";
import { useInView } from "motion/react";
import { CountUp, Reveal, Stagger, StaggerItem } from "@workspace/ui/components/motion";
import guests from "../assets/photos/chip-guests.webp";
import plate from "../assets/photos/chip-plate.webp";
import prep from "../assets/photos/chip-prep.webp";
import { Section } from "../components/bits";

/** Counted from the product itself, not from customers. */
const FACTS = [
  { n: 12, unit: "tools", text: "in one platform, all included" },
  { n: 6, unit: "roles", text: "each with a login and a screen of its own" },
  { n: 3, unit: "ways to order", text: "dine-in, takeaway and delivery" },
  { n: 15, unit: "minutes", text: "before a waiting ticket turns red" },
];

const Inline = ({ src }: { src: string }) => <img src={src} alt="" width={360} height={200} loading="lazy" className="mx-[0.12em] inline-block h-[0.82em] w-[1.5em] translate-y-[-0.06em] rounded-full object-cover align-middle" />;

export function Statement() {
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, amount: 0.4 });
  return (
    <Section>
      <Reveal>
        <p className="mx-auto max-w-5xl text-center font-display text-[clamp(1.875rem,1.2rem+2.7vw,3.5rem)] leading-[1.2] font-bold tracking-[-0.045em] text-balance">
          Guests <Inline src={guests} /> order once. The kitchen <Inline src={prep} /> cooks it, the waiter <Inline src={plate} /> serves it, and the bill is already waiting.
        </p>
      </Reveal>
      <div ref={box}>
        <Stagger step={0.08} className="mt-16 grid grid-cols-2 gap-x-6 gap-y-10 lg:mt-20 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-line">
          {FACTS.map((f) => (
            <StaggerItem key={f.unit} className="lg:px-8 lg:first:pl-0">
              <p className="flex flex-wrap items-baseline gap-x-2 font-display font-bold tracking-tight">
                <CountUp value={seen ? f.n : 0} className="min-h-[1em] text-5xl text-brand sm:text-6xl" /> <span className="text-lg">{f.unit}</span>
              </p>
              <p className="mt-2 text-pretty text-quiet">{f.text}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </Section>
  );
}
