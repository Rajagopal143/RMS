import { CalendarRange, Check, Users } from "lucide-react";
import { DemoButton } from "../components/demo";
import { FEATURE_LIST } from "../content";

/** No amounts here: plans and prices are set per platform, and none have been confirmed for publishing. */
export function Pricing() {
  return (
    <div id="pricing" className="px-3 sm:px-6">
      <section className="wash-sky mx-auto max-w-[96rem] rounded-[2rem] px-4 py-16 sm:rounded-[2.5rem] sm:px-10 sm:py-24">
        <div className="mx-auto max-w-[72rem]">
          <h2 className="title mx-auto max-w-3xl text-center">Every tool in every plan</h2>
          <p className="mx-auto mt-5 max-w-xl text-center text-lg text-pretty text-quiet">You choose a plan by the size of your team, not by what you're allowed to use.</p>
          <div className="frost frost-flat mt-12 grid rounded-[1.75rem] p-2.5 lg:grid-cols-[1.35fr_1fr]">
            <div className="p-5 sm:p-9">
              <h3 className="font-display text-xl font-bold tracking-tight">Included from day one</h3>
              <ul className="mt-6 grid gap-x-8 gap-y-3.5 sm:grid-cols-2">
                {FEATURE_LIST.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 font-medium">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-success-soft text-success-ink">
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                    {f.name}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col rounded-[1.25rem] bg-white p-6 shadow-card sm:p-9">
              <h3 className="font-display text-xl font-bold tracking-tight">What sets your price</h3>
              <dl className="mt-6 space-y-6">
                {[
                  { icon: Users, name: "Staff logins", text: "How many people need a login of their own." },
                  { icon: CalendarRange, name: "How long it runs", text: "Plans run for a fixed period, then renew." },
                ].map((d) => (
                  <div key={d.name} className="flex gap-4">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ice text-brand">
                      <d.icon className="size-5" />
                    </span>
                    <div>
                      <dt className="font-semibold">{d.name}</dt>
                      <dd className="mt-0.5 text-pretty text-quiet">{d.text}</dd>
                    </div>
                  </div>
                ))}
              </dl>
              <p className="mt-8 mb-5 text-pretty text-quiet lg:mt-auto lg:pt-8">Tell us your team size and we'll suggest a plan, with its price.</p>
              <DemoButton className="w-full" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
