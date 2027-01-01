import { useEffect } from "react";
import { Link } from "react-router";
import { ArrowDown, ArrowRight, Bluetooth, MonitorSmartphone, Network, Usb } from "lucide-react";
import { Logo } from "@workspace/ui/components/brand";
import { Button } from "@workspace/ui/components/button";
import { Parallax, Reveal, Stagger, StaggerItem } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import { useSession } from "../lib/session";
import dashboard from "../assets/welcome/dashboard.webp";
import kitchen from "../assets/welcome/kitchen.webp";
import tables from "../assets/welcome/tables.webp";
import waiter from "../assets/welcome/waiter.webp";

/** One order, followed from the table to the owner's numbers. */
const STEPS = [
  {
    title: "The waiter takes it at the table",
    text: "Pick the table, tap the foods, add a note like “less spicy”. It goes to the kitchen from their phone, with no walk to the counter.",
    image: waiter,
    alt: "Waiter's phone showing which tables are free, in the kitchen and ready to serve",
    size: [640, 1313],
    phone: true,
  },
  {
    title: "Each cook sees only their own foods",
    text: "Noodles go to one screen and breads to another. Cooks press Start, then Done, and a ticket turns red when it has waited 15 minutes.",
    image: kitchen,
    alt: "Kitchen screen with order tickets, waiting times and Start and Done buttons",
    size: [1500, 562],
  },
  {
    title: "The counter settles the bill",
    text: "See what every table has ordered and what is still cooking. Take cash, UPI or card, give a discount, print the bill, and the table is free again.",
    image: tables,
    alt: "Tables screen with one table's bill open, ready to settle",
    size: [1500, 938],
  },
];

const PEOPLE = [
  { who: "Owners and managers", what: "Sales, spending and profit for any dates. Menu, prices, staff logins and printers." },
  { who: "Cashiers", what: "Dine-in, takeaway and delivery bills, open tables, past orders and daily expenses." },
  { who: "Waiters", what: "Every table on their phone, with an alert when food is ready to serve." },
  { who: "Cooks", what: "A live list of what to make next, oldest order first, with a total for each food." },
  { who: "Packers", what: "Takeaway and delivery orders to tick off item by item before handing over." },
];

const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

export function WelcomePage() {
  const { user } = useSession();
  useEffect(() => {
    document.title = "RMS · Restaurant Management System";
    window.scrollTo(0, 0);
  }, []);
  const enter = user ? "Open RMS" : "Sign in";

  return (
    <div className="bg-background">
      <header className="glass-navy sticky top-0 z-20 border-b border-white/10 px-5 text-white">
        <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-2">
          <Logo />
          <span className="ml-1 text-lg font-bold">RMS</span>
          <nav aria-label="Page" className="ml-auto flex items-center gap-1 text-sm">
            <button onClick={() => goTo("order")} className="min-h-10 rounded-lg px-3 text-white/80 hover:bg-white/10 hover:text-white max-sm:hidden">
              How it works
            </button>
            <button onClick={() => goTo("people")} className="min-h-10 rounded-lg px-3 text-white/80 hover:bg-white/10 hover:text-white max-sm:hidden">
              Who it's for
            </button>
            <Button asChild className="ml-2">
              <Link to="/">{enter}</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="navy-ground overflow-hidden px-5 pt-16 text-white sm:pt-24">
          <Stagger step={0.08} className="mx-auto max-w-6xl">
            <StaggerItem>
              <h1 className="max-w-3xl text-4xl leading-[1.08] font-bold text-balance sm:text-6xl">Every order, from the table to the till.</h1>
            </StaggerItem>
            <StaggerItem>
              <p className="mt-5 max-w-xl text-lg text-pretty text-white/80">RMS connects your waiters, kitchen and counter, so food reaches the right table and you know what you sold today.</p>
            </StaggerItem>
            <StaggerItem className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 text-base">
                <Link to="/">
                  {enter} <ArrowRight />
                </Link>
              </Button>
              <button onClick={() => goTo("order")} className="inline-flex h-12 items-center gap-2 rounded-lg border border-white/25 px-6 font-semibold transition-colors hover:bg-white/10">
                Follow an order <ArrowDown className="size-4" />
              </button>
            </StaggerItem>
            <StaggerItem className="mt-14 sm:mt-20">
              <img src={dashboard} width={1800} height={1125} alt="RMS dashboard with sales, orders, expenses and live kitchen status" className="-mb-8 w-full rounded-t-2xl border border-white/15 shadow-float sm:-mb-16" />
            </StaggerItem>
          </Stagger>
        </section>

        <section id="order" className="scroll-mt-16 px-5 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl">
            <Reveal>
              <h2 className="max-w-2xl text-3xl font-bold text-balance sm:text-4xl">Follow one order through the restaurant</h2>
            </Reveal>
            <ol className="mt-12 space-y-20 sm:mt-16 sm:space-y-28">
              {STEPS.map((s, i) => (
                <li key={s.title} className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
                  <Reveal className={cn("lg:col-span-4", i % 2 === 1 && "lg:order-2")}>
                    <span className="grid size-10 place-items-center rounded-full bg-navy font-bold text-white tabular">{i + 1}</span>
                    <h3 className="mt-5 text-2xl font-bold text-balance">{s.title}</h3>
                    <p className="mt-3 text-pretty text-muted-foreground">{s.text}</p>
                  </Reveal>
                  <Reveal delay={0.08} className="lg:col-span-8">
                    {s.phone ? (
                      <div className="navy-ground relative flex max-h-[34rem] justify-center overflow-hidden rounded-3xl px-6 pt-10">
                        <Parallax distance={-24} className="absolute top-10 -right-16 size-72 rounded-full bg-teal/30 blur-3xl" />
                        <img src={s.image} width={s.size[0]} height={s.size[1]} loading="lazy" alt={s.alt} className="relative h-auto w-64 self-start rounded-t-[2rem] border-x-6 border-t-6 border-navy-deep shadow-float sm:w-72" />
                      </div>
                    ) : (
                      <img src={s.image} width={s.size[0]} height={s.size[1]} loading="lazy" alt={s.alt} className="h-auto w-full rounded-2xl border shadow-lift" />
                    )}
                  </Reveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="people" className="scroll-mt-16 border-y bg-card px-5 py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-12">
            <Reveal className="lg:col-span-4">
              <h2 className="text-3xl font-bold text-balance sm:text-4xl">Everyone gets the screen they need</h2>
              <p className="mt-4 text-pretty text-muted-foreground">Each person has their own login and sees only their part of the work.</p>
            </Reveal>
            <Stagger className="lg:col-span-8">
              <dl className="divide-y">
                {PEOPLE.map((p) => (
                  <StaggerItem key={p.who} className="grid gap-1 py-5 first:pt-0 sm:grid-cols-[13rem_1fr] sm:gap-6">
                    <dt className="text-lg font-semibold">{p.who}</dt>
                    <dd className="text-pretty text-muted-foreground">{p.what}</dd>
                  </StaggerItem>
                ))}
              </dl>
            </Stagger>
          </div>
        </section>

        <section className="px-5 py-20 sm:py-28">
          <Reveal className="mx-auto max-w-6xl">
            <h2 className="max-w-2xl text-3xl font-bold text-balance sm:text-4xl">Works with the devices you have</h2>
            <p className="mt-4 max-w-2xl text-pretty text-muted-foreground">
              Waiters, cooks and packers use any phone, tablet or computer with a browser. The desktop app at the counter prints bills and kitchen tickets straight to your printers.
            </p>
            <ul className="mt-8 flex flex-wrap gap-3">
              {[
                { icon: MonitorSmartphone, label: "Phones, tablets and computers" },
                { icon: Usb, label: "USB printers" },
                { icon: Network, label: "Network printers" },
                { icon: Bluetooth, label: "Bluetooth printers" },
              ].map((d) => (
                <li key={d.label} className="panel flex items-center gap-3 px-4 py-3 text-sm font-semibold">
                  <d.icon className="size-5 text-teal" /> {d.label}
                </li>
              ))}
            </ul>
          </Reveal>
        </section>
      </main>

      <footer className="navy-ground px-5 py-16 text-white sm:py-20">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-8">
          <div>
            <h2 className="text-3xl font-bold">Ready for the next order?</h2>
            <p className="mt-3 max-w-md text-white/80">Your RMS provider sets up your restaurant and its owner login.</p>
          </div>
          <Button asChild size="lg" className="h-12 text-base">
            <Link to="/">
              {enter} <ArrowRight />
            </Link>
          </Button>
        </div>
        <p className="mx-auto mt-14 max-w-6xl border-t border-white/10 pt-6 text-sm text-white/70">RMS, Restaurant Management System. Screens show a demo restaurant.</p>
      </footer>
    </div>
  );
}
