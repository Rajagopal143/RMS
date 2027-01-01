import guests from "../assets/photos/guests.webp";
import { Photo, Wordmark } from "../components/bits";
import { DemoButton } from "../components/demo";
import { FEATURE_LIST } from "../content";
import { site } from "../site";
import { SOLUTIONS } from "../solutions";
import type { Openers } from "./header";

export function Closing() {
  return (
    <section id="contact" className="relative px-3 sm:px-6">
      <div className="relative mx-auto max-w-[96rem]">
        <Photo src={guests} alt="Four friends sharing dishes at a tiled restaurant table" size={[1800, 1000]} className="h-[26rem] rounded-[2rem] sm:h-[36rem] sm:rounded-[2.5rem] lg:h-[46rem]" imgClass="object-[50%_35%]" />
        <div className="frost frost-strong relative z-10 mx-3 -mt-36 rounded-[1.75rem] p-7 text-center sm:mx-auto sm:max-w-4xl sm:p-12 lg:absolute lg:inset-x-0 lg:bottom-8 lg:mt-0">
          <h2 className="title">Ready to Transform the Way You Run Your Restaurant?</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-pretty text-quiet">Discover a smarter way to manage your restaurant operations with FOODY.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <DemoButton />
            <DemoButton look="plain" topic="contact">
              Contact Our Team
            </DemoButton>
          </div>
        </div>
      </div>
    </section>
  );
}

const link = "inline-flex min-h-9 items-center text-quiet underline-offset-4 hover:text-brand hover:underline max-lg:min-h-11";

export function Footer({ base = "", onFeature, onSolution }: { base?: string } & Openers) {
  const contact = [
    site.email && { href: `mailto:${site.email}`, label: site.email },
    site.phone && { href: `tel:${site.phone}`, label: site.phone },
    site.whatsapp && { href: `https://wa.me/${site.whatsapp}`, label: "WhatsApp" },
  ].filter((c) => !!c);
  return (
    <footer className="overflow-hidden px-5 pt-20 sm:px-8 sm:pt-28">
      <div className="mx-auto max-w-[80rem]">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Wordmark className="text-4xl" />
            <p className="mt-5 max-w-xs font-display text-lg leading-snug font-bold tracking-tight text-pretty">Smart Restaurant Management, Simplified.</p>
            <p className="mt-3 max-w-sm text-pretty text-quiet">Billing, kitchen, tables, packing, expenses and reports on one platform.</p>
            <ul className="mt-5">
              {contact.map((c) => (
                <li key={c.label}>
                  <a href={c.href} className={link}>
                    {c.label}
                  </a>
                </li>
              ))}
              {!contact.length && (
                <li>
                  <DemoButton topic="contact" look="plain" className="min-h-11 px-5">
                    Contact our team
                  </DemoButton>
                </li>
              )}
              {site.address && <li className="max-w-sm text-quiet">{site.address}</li>}
            </ul>
            {site.social.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-5">
                {site.social.map((s) => (
                  <li key={s.name}>
                    <a href={s.url} className={link}>
                      {s.name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <nav aria-label="Features" className="lg:col-span-4">
            <h2 className="font-display font-bold">Features</h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-6">
              {FEATURE_LIST.map((f) => (
                <li key={f.id}>
                  <a href={`${base}#features`} onClick={() => onFeature?.(f.id)} className={link}>
                    {f.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Solutions" className="lg:col-span-2">
            <h2 className="font-display font-bold">Solutions</h2>
            <ul className="mt-3 max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-6">
              {SOLUTIONS.map((s) => (
                <li key={s.id}>
                  <a href={`${base}#solutions`} onClick={() => onSolution?.(s.id)} className={link}>
                    {s.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Product" className="lg:col-span-2">
            <h2 className="font-display font-bold">FOODY</h2>
            <ul className="mt-3 max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-6">
              {[
                ["Home", `${base}#top`],
                ["How it works", `${base}#how`],
                ["Try an order", `${base}#try`],
                ["About", `${base}#about`],
                ["Pricing", `${base}#pricing`],
                ["Questions", `${base}#faq`],
                ["Login", site.loginUrl],
              ].map(([label, href]) => (
                <li key={label}>
                  <a href={href} className={link}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-14 flex flex-wrap items-center gap-x-8 gap-y-1 border-t border-line pt-5 text-sm">
          <p className="mr-auto py-2 text-quiet">© {__YEAR__} FOODY. Product screens show a demo restaurant.</p>
          <a href="/privacy.html" className={link}>
            Privacy Policy
          </a>
          <a href="/terms.html" className={link}>
            Terms and Conditions
          </a>
        </div>
      </div>
    </footer>
  );
}
