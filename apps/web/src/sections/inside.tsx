import { useState } from "react";
import { Check, PackageCheck } from "lucide-react";
import { Reveal } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import chefs from "../assets/photos/chefs.webp";
import counter from "../assets/photos/counter.webp";
import curry from "../assets/photos/curry.webp";
import handover from "../assets/photos/handover.webp";
import waiter from "../assets/photos/waiter.webp";
import { Photo, Section, SeeIt, Shot } from "../components/bits";
import { SCREENS } from "../components/screens";
import type { FeatureId } from "../content";
import { Bill } from "../live/paper";

type Go = (id: FeatureId) => void;

/** A packing slip the visitor can tick off. Like the app, it can't close until every item is checked. */
const SLIP = ["2 × Chicken Fried Rice", "2 × Masala Chaas", "1 × Tandoori Chicken (Half)"];
function PackingSlip() {
  const [done, setDone] = useState<string[]>([SLIP[0]!]);
  const left = SLIP.length - done.length;
  return (
    <div className="frost frost-strong rounded-[1.5rem] p-5 sm:p-6">
      <p className="flex items-baseline justify-between font-display text-xl font-bold">
        #1937 <span className="font-sans text-sm font-medium text-quiet">Delivery for Imran</span>
      </p>
      <ul className="mt-3 divide-y divide-ink/8 border-y border-ink/8">
        {SLIP.map((s) => {
          const on = done.includes(s);
          return (
            <li key={s}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3">
                <input type="checkbox" className="peer sr-only" checked={on} onChange={() => setDone(on ? done.filter((d) => d !== s) : [...done, s])} />
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring", on ? "border-success-ink bg-success-ink text-white" : "border-input bg-white")}>{on && <Check className="size-4" strokeWidth={3} />}</span>
                <span className={cn("transition-colors", on && "text-quiet line-through")}>{s}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p role="status" className={cn("mt-4 flex min-h-12 items-center justify-center gap-2 rounded-xl font-semibold transition-colors", left ? "bg-ice text-brand" : "bg-success-ink text-white")}>
        {!left && <PackageCheck className="size-5" />} {left ? `Check ${left} more` : "Ready to hand over"}
      </p>
    </div>
  );
}

/** Menu rows with the same availability switch the app has. */
const FOODS = [
  { name: "Paneer Tikka", price: "₹260" },
  { name: "Butter Naan", price: "₹60" },
  { name: "Hakka Noodles", price: "₹190" },
];
function Availability() {
  const [off, setOff] = useState<string[]>(["Hakka Noodles"]);
  return (
    <ul className="frost frost-strong space-y-1 rounded-[1.25rem] p-2">
      {FOODS.map((f) => {
        const on = !off.includes(f.name);
        return (
          <li key={f.name}>
            <button role="switch" aria-checked={on} aria-label={`${f.name} available`} onClick={() => setOff(on ? [...off, f.name] : off.filter((o) => o !== f.name))} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-white/70">
              <span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
              <span className="tabular text-sm text-quiet">{on ? f.price : "Sold out"}</span>
              <span className={cn("flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors", on ? "bg-brand" : "bg-[#a9b6c6]")}>
                <span className={cn("size-5 rounded-full bg-white shadow-sm transition-transform duration-200", on && "translate-x-4")} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const ROLES = [
  { role: "Owner", sees: "Everything" },
  { role: "Manager", sees: "Service and setup" },
  { role: "Cashier", sees: "Billing and tables" },
  { role: "Waiter", sees: "Tables on a phone" },
  { role: "Cook", sees: "Their own foods" },
  { role: "Packing", sees: "Bags to check" },
];

/** From the demo restaurant's own month of expenses. */
const SPEND = [
  { tag: "Meat and fish", share: 35, color: "bg-brand" },
  { tag: "Vegetables", share: 34, color: "bg-sky" },
  { tag: "Gas", share: 30, color: "bg-[#a98be0]" },
  { tag: "Maintenance", share: 1, color: "bg-warning" },
];

const tile = "relative flex flex-col overflow-hidden rounded-[1.75rem] p-7 sm:p-9";

export function Inside({ onFeature }: { onFeature: Go }) {
  return (
    <div id="inside" className="overflow-x-clip">
      {/* Counter: the photo leads, the billing screen sits on it like a second monitor. */}
      <Section className="pt-0! sm:pt-0! lg:pt-0!">
        <div className="relative lg:pb-52">
          <Photo src={counter} alt="A cafe owner at a marble counter with a tablet till" size={[1500, 1000]} className="h-72 sm:h-[30rem] lg:h-[40rem] lg:w-[72%]" imgClass="object-[70%_50%]" />
          <Reveal y={40} className="relative z-10 mx-4 -mt-24 sm:mx-10 lg:absolute lg:right-0 lg:bottom-0 lg:m-0 lg:w-[56%]">
            <Shot screen={SCREENS.billing} crop="max-sm:aspect-[4/3] max-sm:object-right" />
          </Reveal>
          <div className="mt-10 lg:absolute lg:top-4 lg:right-0 lg:mt-0 lg:w-[24%]">
            <h3 className="subtitle">Bill a table, a takeaway or a delivery in seconds</h3>
            <p className="mt-4 text-pretty text-quiet">New staff can follow it on their first shift.</p>
            <SeeIt onClick={() => onFeature("pos")}>See billing</SeeIt>
          </div>
        </div>
      </Section>

      {/* Kitchen: text, tall photo, and the screen bridging them. */}
      <section className="wash-lavender px-5 py-20 sm:px-8 sm:py-28 lg:py-32">
        <div className="mx-auto grid max-w-[80rem] gap-10 lg:grid-cols-12 lg:gap-0">
          <div className="lg:col-span-7 lg:flex lg:flex-col lg:justify-between lg:pr-16">
            <div>
              <h2 className="title max-w-xl">A calmer kitchen, one ticket at a time</h2>
              <p className="mt-5 max-w-md text-lg text-pretty text-quiet">The tandoor sees naan. The wok sees noodles. Nobody reads someone else's ticket.</p>
              <SeeIt onClick={() => onFeature("kitchen")}>See the kitchen display</SeeIt>
            </div>
            <Reveal y={40} className="relative z-10 mt-10 lg:-mr-52 lg:mb-14">
              <Shot screen={SCREENS.kitchen} crop="max-sm:aspect-[4/3] max-sm:object-left-top" />
            </Reveal>
          </div>
          <Photo src={chefs} alt="Two chefs in whites slicing and plating together" size={[1000, 1200]} className="h-96 max-lg:order-first sm:h-[30rem] lg:col-span-5 lg:h-[48rem]" />
        </div>
      </section>

      {/* Floor: a person between the two screens they move between. */}
      <Section>
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="title">Waiters stay with guests, not at the till</h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-pretty text-quiet">Take the order at the table. When a dish is ready, the phone says so.</p>
        </div>
        <div className="mt-14 grid items-center gap-8 lg:grid-cols-[1fr_24rem_1fr] lg:gap-0">
          <Reveal y={40} className="relative z-10 flex justify-center max-lg:order-2 lg:justify-end">
            <img src={SCREENS.waiter.src} alt={SCREENS.waiter.alt} width={702} height={1440} loading="lazy" decoding="async" className="aspect-[10/17] h-auto w-64 rounded-[2.25rem] border-6 border-white object-cover object-top shadow-float lg:-mr-14" />
          </Reveal>
          <Photo src={waiter} alt="A smiling waiter in a leather apron carrying two plates" size={[1000, 1200]} className="h-[26rem] max-lg:order-1 sm:h-[34rem] lg:h-[40rem]" imgClass="object-[60%_30%]" />
          <Reveal y={40} delay={0.1} className="relative z-10 max-lg:order-3 lg:-ml-14 lg:w-[112%]">
            <Shot screen={SCREENS.tables} crop="aspect-[6/5] object-left-top" />
          </Reveal>
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-x-10">
          <SeeIt onClick={() => onFeature("waiter")}>See the waiter's phone</SeeIt>
          <SeeIt onClick={() => onFeature("tables")}>See every table</SeeIt>
        </div>
      </Section>

      {/* Takeaway: full-width photo with a slip to tick. */}
      <div className="px-3 sm:px-6">
        <section className="relative isolate mx-auto max-w-[96rem] overflow-hidden rounded-[2rem] sm:rounded-[2.5rem]">
          <img src={handover} alt="A server handing a takeaway bag to a guest" width={1200} height={900} loading="lazy" decoding="async" className="h-80 w-full object-cover object-[50%_40%] sm:h-[28rem] lg:absolute lg:inset-0 lg:-z-10 lg:h-full" />
          <div className="mx-auto grid max-w-[84rem] gap-5 max-lg:-mt-20 max-lg:p-4 lg:min-h-[42rem] lg:grid-cols-[1fr_25rem] lg:content-end lg:items-end lg:p-12">
            <div className="frost frost-strong relative rounded-[1.75rem] p-7 sm:p-9 lg:max-w-md">
              <h2 className="subtitle">Nothing missing from the bag</h2>
              <p className="mt-3 text-pretty text-quiet">Orders reach packing when every cook is done. Tick off the last items to see how it closes.</p>
              <SeeIt onClick={() => onFeature("packing")}>See packing</SeeIt>
            </div>
            <PackingSlip />
          </div>
        </section>
      </div>

      {/* Setup: a bento of four, each shown a different way. */}
      <Section>
        <h2 className="title max-w-2xl">Set it up once. Change it any time.</h2>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-12 lg:grid-rows-[auto_auto]">
          <article className={cn(tile, "isolate min-h-[34rem] justify-between sm:col-span-2 lg:col-span-5 lg:row-span-2")}>
            <img src={curry} alt="A pan of creamy tomato curry with fresh herbs" width={900} height={900} loading="lazy" decoding="async" className="absolute inset-0 -z-10 size-full object-cover" />
            <div className="frost frost-strong -m-3 rounded-[1.25rem] p-5">
              <h3 className="subtitle">Sold out? Switch it off.</h3>
              <p className="mt-2 text-pretty text-quiet">Nobody can order it, at the counter or at a table.</p>
              <SeeIt onClick={() => onFeature("menu")}>See the menu</SeeIt>
            </div>
            <div className="-m-3">
              <Availability />
            </div>
          </article>

          <article className={cn(tile, "wash-sky sm:col-span-2 lg:col-span-7")}>
            <div className="grid gap-8 sm:grid-cols-[1fr_1.25fr]">
              <div>
                <h3 className="subtitle">Six roles, six views</h3>
                <p className="mt-3 text-pretty text-quiet">People see their own work and nothing else.</p>
                <SeeIt onClick={() => onFeature("staff")}>See staff logins</SeeIt>
              </div>
              <ul className="grid grid-cols-2 gap-2.5">
                {ROLES.map((r) => (
                  <li key={r.role} className="frost frost-flat rounded-2xl px-4 py-3">
                    <b className="block font-display">{r.role}</b>
                    <span className="text-sm text-quiet">{r.sees}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>

          <article className={cn(tile, "border border-line bg-white lg:col-span-4")}>
            <h3 className="subtitle">See where the money goes</h3>
            <div aria-hidden className="mt-7 flex h-4 gap-1 overflow-hidden rounded-full">
              {SPEND.map((s) => (
                <span key={s.tag} className={s.color} style={{ width: `${s.share}%` }} />
              ))}
            </div>
            <ul className="mt-5 space-y-2">
              {SPEND.map((s) => (
                <li key={s.tag} className="flex items-center gap-2.5">
                  <span aria-hidden className={cn("size-2.5 rounded-full", s.color)} />
                  {s.tag} <span className="tabular ml-auto text-quiet">{s.share}%</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto">
              <SeeIt onClick={() => onFeature("expenses")}>See expenses</SeeIt>
            </div>
          </article>

          <article className={cn(tile, "wash-lavender max-h-[30rem] pb-0! lg:col-span-3 lg:px-6!")}>
            <h3 className="subtitle">Prints a clear bill</h3>
            <SeeIt onClick={() => onFeature("printers")}>See printers</SeeIt>
            <div className="mt-5 min-h-0 flex-1 overflow-hidden">
              <Bill />
            </div>
          </article>
        </div>
      </Section>
    </div>
  );
}
