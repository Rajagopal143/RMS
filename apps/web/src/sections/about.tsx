import { Stagger, StaggerItem } from "@workspace/ui/components/motion";
import team from "../assets/photos/team.webp";
import { Photo } from "../components/bits";

const REASONS = [
  { title: "One system, not five", text: "Orders, kitchen, tables, expenses and reports share the same data." },
  { title: "Easy from the first shift", text: "Big buttons and plain words. A cook needs two: Start and Done." },
  { title: "Live on every screen", text: "Tables and tickets update while you look at them." },
  { title: "Runs on what you own", text: "Phones, tablets and computers with a browser. No special machines." },
  { title: "You stay in charge", text: "Menu, prices, tables, printers and logins are yours to change." },
];

/** What FOODY stands for, until there are real customers to quote. */
export function About() {
  return (
    <section id="about" className="px-5 pb-20 sm:px-8 sm:pb-28 lg:pb-36">
      <div className="mx-auto grid max-w-[80rem] gap-12 lg:grid-cols-2 lg:gap-20">
        <div className="relative lg:sticky lg:top-28 lg:self-start">
          <Photo src={team} alt="Two restaurant owners in aprons standing behind their counter" size={[1400, 1000]} className="h-[24rem] sm:h-[32rem] lg:h-[36rem]" imgClass="object-[58%_50%]" />
          <p className="frost frost-strong absolute inset-x-4 bottom-4 rounded-[1.25rem] p-5 font-display text-lg leading-snug font-bold tracking-tight text-pretty sm:inset-x-6 sm:bottom-6 sm:p-7 sm:text-2xl">Everything Your Restaurant Needs. One Smart Platform.</p>
        </div>
        <div>
          <h2 className="title">Smart restaurant management, simplified</h2>
          <p className="mt-5 text-lg text-pretty text-quiet">FOODY is built on a single idea: an order is entered once, and everyone who touches it sees the same thing.</p>
          <Stagger step={0.08} role="list" className="mt-10 divide-y divide-line border-t border-line">
            {REASONS.map((r) => (
              <StaggerItem key={r.title} role="listitem" className="grid gap-x-8 gap-y-1 py-6 sm:grid-cols-[13rem_1fr]">
                <h3 className="font-display text-lg font-bold tracking-tight">{r.title}</h3>
                <p className="text-pretty text-quiet">{r.text}</p>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </div>
    </section>
  );
}
