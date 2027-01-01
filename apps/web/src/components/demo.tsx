import {
  createContext,
  useContext,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Check, Copy, Mail, MessageCircle, Phone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Textarea } from "@workspace/ui/components/textarea";
import { site } from "../site";
import { ctaClass } from "../lib";

type Topic = "demo" | "contact";
const Context = createContext<(topic: Topic) => void>(() => {});
// eslint-disable-next-line react-refresh/only-export-components -- the hook lives beside its provider
export const useDemo = () => useContext(Context);

const TYPES = [
  "Restaurant",
  "Cafe",
  "Quick service",
  "Cloud kitchen",
  "Bakery",
  "Food court",
  "More than one outlet",
  "Something else",
];
const field = "h-12 rounded-xl text-base sm:h-12 md:text-base";

/**
 * There is no enquiry service behind the site, so the form writes the message and hands it to the
 * visitor's own email or WhatsApp. It never says something was sent when it wasn't.
 */
function Enquiry({ topic }: { topic: Topic }) {
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function write(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    const lines = [
      topic === "demo"
        ? "I would like a free demo of FOODY."
        : "I have a question about FOODY.",
      "",
      `Name: ${get("name")}`,
      `Phone: ${get("phone")}`,
      `Restaurant: ${get("restaurant")}`,
      `Type: ${get("type")}`,
    ];
    if (get("note")) lines.push("", get("note"));
    setMessage(lines.join("\n"));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message!);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (message) {
    const subject =
      topic === "demo" ? "FOODY demo request" : "Question about FOODY";
    return (
      <div className="grid gap-4">
        <p role="status" className="text-pretty">
          {site.email || site.whatsapp
            ? "Your message is ready. Choose how to send it."
            : "Your message is ready. Copy it and send it to your FOODY provider."}
        </p>
        <pre className="overflow-x-auto rounded-xl bg-ice p-4 font-sans whitespace-pre-wrap select-all">
          {message}
        </pre>
        <div className="grid gap-2">
          {site.email && (
            <a
              className={ctaClass()}
              href={`mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}
            >
              <Mail /> Send by email
            </a>
          )}
          {site.whatsapp && (
            <a
              className={ctaClass(site.email ? "plain" : "primary")}
              href={`https://wa.me/${site.whatsapp}?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle /> Send on WhatsApp
            </a>
          )}
          <button
            className={ctaClass(
              site.email || site.whatsapp ? "plain" : "primary",
            )}
            onClick={copy}
          >
            {copied ? <Check /> : <Copy />}{" "}
            {copied ? "Copied" : "Copy the message"}
          </button>
          <button
            className="min-h-11 font-semibold underline-offset-4 hover:underline"
            onClick={() => setMessage(null)}
          >
            Change my details
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={write} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">
          Your name
          <Input name="name" autoComplete="name" required className={field} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          Phone
          <Input
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            pattern="[0-9+\-\s\(\)]{7,20}"
            title="A phone number, like 98765 43210"
            className={field}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          Restaurant name
          <Input
            name="restaurant"
            autoComplete="organization"
            required
            className={field}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          Type
          <select
            name="type"
            className={`${field} border border-input bg-card px-3 shadow-xs`}
          >
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        {topic === "demo"
          ? "Anything we should know? (optional)"
          : "Your question"}
        <Textarea
          name="note"
          required={topic === "contact"}
          className="min-h-24 rounded-xl bg-card text-base md:text-base"
        />
      </label>
      <button type="submit" className={ctaClass()}>
        Write my message
      </button>
      {topic === "contact" && site.phone && (
        <a
          href={`tel:${site.phone}`}
          className="inline-flex min-h-11 items-center justify-center gap-2 font-semibold underline-offset-4 hover:underline"
        >
          <Phone className="size-4" /> Or call {site.phone}
        </a>
      )}
    </form>
  );
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const [topic, setTopic] = useState<Topic>("demo");
  const [open, setOpen] = useState(false);
  return (
    <Context.Provider
      value={(t) => {
        setTopic(t);
        setOpen(true);
      }}
    >
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-[1.75rem] sm:max-w-xl sm:p-8">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">
              {topic === "demo" ? "Book a free demo" : "Contact our team"}
            </DialogTitle>
            <DialogDescription className="text-base">
              {topic === "demo"
                ? "Tell us about your restaurant and see FOODY set up the way you work."
                : "Ask about features, plans or help with your account."}
            </DialogDescription>
          </DialogHeader>
          <Enquiry key={topic} topic={topic} />
        </DialogContent>
      </Dialog>
    </Context.Provider>
  );
}

export function DemoButton({
  look = "primary",
  className,
  children = "Book a Free Demo",
  topic = "demo",
}: {
  look?: Parameters<typeof ctaClass>[0];
  className?: string;
  children?: ReactNode;
  topic?: Topic;
}) {
  const open = useDemo();
  return (
    <button onClick={() => open(topic)} className={ctaClass(look, className)}>
      {children}
    </button>
  );
}
