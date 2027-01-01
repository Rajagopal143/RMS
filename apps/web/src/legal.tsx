import type { ReactNode } from "react";
import { Footer } from "./sections/closing";
import { Header } from "./sections/header";

function Legal({ title, intro, parts }: { title: string; intro: string; parts: [heading: string, text: ReactNode][] }) {
  return (
    <>
      <Header base="/" />
      <main id="top" className="mx-auto max-w-3xl px-5 pt-36 pb-20 sm:px-8 sm:pt-44 sm:pb-28">
        <h1 className="title">{title}</h1>
        <p className="mt-6 text-lg text-pretty text-muted-foreground">{intro}</p>
        {parts.map(([heading, text]) => (
          <section key={heading} className="mt-10">
            <h2 className="font-display text-2xl font-bold tracking-tight">{heading}</h2>
            <p className="mt-3 text-pretty">{text}</p>
          </section>
        ))}
      </main>
      <Footer base="/" />
    </>
  );
}

/** Describes what this website does in code. Review both pages with a lawyer before going live. */
export const Privacy = () => (
  <Legal
    title="Privacy Policy"
    intro="This page covers the FOODY website. It does not cover the FOODY product, where each restaurant holds its own records."
    parts={[
      ["What we collect when you visit", "This website sets no cookies and has no analytics or advertising trackers. The company that hosts it may keep standard server logs, such as your IP address and the pages requested."],
      ["When you ask for a demo or contact us", "The form writes a message in your browser. Nothing leaves your device until you choose to send that message yourself, by email or WhatsApp. We then have the details you put in it: your name, phone number, restaurant and question."],
      ["How we use it", "To reply to you and arrange your demo."],
      ["Asking us to delete it", "Contact us and ask for your message and details to be deleted."],
      ["Links to other services", "If you send your message with WhatsApp or an email service, that service's own privacy policy applies to it."],
    ]}
  />
);

export const Terms = () => (
  <Legal
    title="Terms and Conditions"
    intro="These terms cover your use of the FOODY website. Using the FOODY product is covered by the agreement made when your restaurant is set up."
    parts={[
      ["Using this website", "You may use this website to learn about FOODY and to ask for a demo. Please don't try to disrupt it or copy it as your own."],
      ["Product information", "We describe what FOODY does as accurately as we can. Features can change as the product develops. Product screens and the interactive examples use a demo restaurant, and its names, orders and amounts are not real."],
      ["Prices", "No price on this website is an offer. Your plan and its price are confirmed with you before you start."],
      ["Ownership", "The FOODY name, design and product screens belong to their owner. Photographs are used under the Unsplash License."],
      ["Questions", "Use Contact Our Team on the home page for any question about these terms."],
    ]}
  />
);
