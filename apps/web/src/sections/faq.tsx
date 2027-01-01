import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@workspace/ui/components/accordion";
import { Section } from "../components/bits";
import { DemoButton } from "../components/demo";

const QUESTIONS = [
  { q: "What is FOODY?", a: "FOODY is a restaurant management system. It brings billing, orders, kitchen screens, tables, packing, menu, staff, printers, expenses and sales reports into one product." },
  { q: "How does restaurant billing work?", a: "For a table, the bill stays open and each new round is added to it. When the food is ready, the counter takes cash, UPI or card and the table is free again. Takeaway and delivery orders are billed when they are placed. Your restaurant's name, address and GST number can print on every bill. FOODY doesn't add tax: guests pay the menu price, less any discount." },
  { q: "Can multiple restaurant departments use FOODY?", a: "Yes. Owners, managers, cashiers, waiters, cooks and packing staff each have their own login, and it opens the screen for their work. They all see the same orders." },
  { q: "Does FOODY support kitchen order management?", a: "Yes. Each cook sees only the food categories you give them, oldest order first. They press Start and then Done for each food. You can also print kitchen tickets, with a separate printer for each kitchen." },
  { q: "How can I request a demo?", a: "Choose Book a Free Demo anywhere on this page and tell us about your restaurant. The form writes the message for you, ready to send." },
  { q: "How do I contact support?", a: "Choose Contact Our Team at the bottom of this page. If you already use FOODY, your FOODY provider can also help with your account, your plan or a password." },
];

export function Faq() {
  return (
    <Section id="faq">
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:sticky lg:top-32 lg:col-span-4 lg:self-start">
          <h2 className="title">Questions owners ask</h2>
          <DemoButton look="plain" className="mt-7" topic="contact">
            Ask another
          </DemoButton>
        </div>
        <Accordion type="single" collapsible defaultValue={QUESTIONS[0]!.q} className="space-y-3 lg:col-span-8">
          {QUESTIONS.map((x) => (
            <AccordionItem key={x.q} value={x.q} className="rounded-[1.5rem] border! border-line! bg-white px-5 transition-shadow data-[state=open]:shadow-lift sm:px-7">
              <AccordionTrigger className="items-center py-5 font-display text-lg font-bold tracking-tight hover:text-brand hover:no-underline [&>svg]:size-5 [&>svg]:text-brand">{x.q}</AccordionTrigger>
              <AccordionContent className="max-w-2xl pb-6 text-base leading-relaxed text-pretty text-quiet">{x.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Section>
  );
}
