import { cn } from "@workspace/ui/lib/utils";
import { Section } from "../components/bits";
import { SOLUTIONS, type SolutionId } from "../solutions";

/** Seven photos side by side; the chosen one opens. Stacked on phones, a row on wide screens. */
export function Solutions({ value, onChange }: { value: SolutionId; onChange: (id: SolutionId) => void }) {
  return (
    <Section id="solutions">
      <div className="grid gap-5 lg:grid-cols-12 lg:items-end">
        <h2 className="title lg:col-span-7">Made for the way you serve</h2>
        <p className="max-w-md text-lg text-pretty text-quiet lg:col-span-5 lg:pl-10">Choose your kind of place to see how FOODY fits it.</p>
      </div>
      <div className="mt-12 flex flex-col gap-2.5 lg:h-[36rem] lg:flex-row lg:gap-3">
        {SOLUTIONS.map((s) => {
          const on = s.id === value;
          return (
            <article
              key={s.id}
              className={cn(
                "group relative isolate min-w-0 overflow-hidden rounded-[1.5rem] transition-[flex-grow,height] duration-600 ease-out-soft lg:h-auto! lg:basis-0 lg:rounded-[1.75rem]",
                on ? "h-[25rem] sm:h-[28rem] lg:grow-[7]" : "h-[4.75rem] lg:grow",
              )}
            >
              <img src={s.photo} alt={s.alt} width={860} height={1000} loading="lazy" decoding="async" className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.04]" />
              {!on && <div aria-hidden className="absolute inset-0 -z-10 bg-white/25 transition-opacity group-hover:opacity-0" />}
              <h3>
                <button onClick={() => onChange(s.id)} aria-expanded={on} aria-controls={`solution-${s.id}`} className={cn("absolute inset-0 rounded-[inherit] outline-offset-[-4px]", on && "pointer-events-none")}>
                  <span
                    className={cn(
                      "absolute font-display font-bold whitespace-nowrap",
                      on ? "sr-only" : "frost frost-strong bottom-1/2 left-4 translate-y-1/2 rounded-full px-4 py-2 lg:bottom-5 lg:left-1/2 lg:-translate-x-1/2 lg:translate-y-0 lg:rotate-180 lg:px-2.5 lg:py-5 lg:[writing-mode:vertical-rl]",
                    )}
                  >
                    {s.name}
                  </span>
                </button>
              </h3>
              <div id={`solution-${s.id}`} hidden={!on} className="frost frost-strong absolute inset-x-3 bottom-3 rounded-[1.25rem] p-5 sm:inset-x-4 sm:bottom-4 sm:p-7 lg:right-auto lg:w-[24rem]">
                <p aria-hidden className="subtitle">
                  {s.name}
                </p>
                <p className="mt-2.5 text-pretty">{s.text}</p>
              </div>
            </article>
          );
        })}
      </div>
    </Section>
  );
}
