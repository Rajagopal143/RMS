import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { api, formatMoney, monthLabel, talkTime, type VoicePricing, type VoiceRestaurantUsage, type VoiceSessionUsage, type VoiceTotals } from "@workspace/shared";
import { todayIso, useApi } from "../../lib/hooks";
import { EmptyState, ErrorNote, FormField, PageHeader } from "../../components/bits";

const thousands = (n: number) => n.toLocaleString("en-IN");

/** What each restaurant's voice conversations used, and the prices that turn it into a bill. */
export function VoiceUsagePage() {
  const thisMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const { data: rows, error, reload } = useApi<VoiceRestaurantUsage[]>(`/platform/voice/usage?month=${month}`);
  const [open, setOpen] = useState<number | null>(null);

  const sum = (key: keyof VoiceTotals) => (rows ?? []).reduce((total, r) => total + r[key], 0);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Voice usage"
        description="Every voice conversation is measured as it passes through your server: what each restaurant used, what Google charges for it and what you bill."
        actions={
          <>
            <Input type="month" className="w-44" value={month} max={thisMonth} onChange={(e) => setMonth(e.target.value || thisMonth)} aria-label="Month" />
            <Button variant="outline" onClick={() => void reload()}>
              Refresh
            </Button>
          </>
        }
      />
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4 [&>*]:bg-card">
        <Stat label="Talk time" value={talkTime(sum("seconds"))} note={`${sum("sessions")} conversations`} />
        <Stat label="Google's cost" value={formatMoney(sum("googlePaise"))} />
        <Stat label="Your margin" value={formatMoney(sum("chargePaise") - sum("googlePaise"))} />
        <Stat label="To bill restaurants" value={formatMoney(sum("chargePaise"))} note={monthLabel(month)} />
      </div>

      <div className="mt-6">
        {rows?.length === 0 ? (
          <EmptyState title="No voice conversations this month">They appear here as soon as a restaurant talks to the assistant.</EmptyState>
        ) : (
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Restaurant</TableHead>
                  <TableHead className="text-right">Talk time</TableHead>
                  <TableHead className="text-right">Tokens in / out</TableHead>
                  <TableHead className="text-right">Google cost</TableHead>
                  <TableHead className="text-right">Bill</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(rows ?? []).map((r) => (
                  <Fragment key={r.restaurantId}>
                    <TableRow>
                      <TableCell>
                        <button className="inline-flex items-center gap-1.5 font-medium hover:underline" aria-expanded={open === r.restaurantId} onClick={() => setOpen(open === r.restaurantId ? null : r.restaurantId)}>
                          {open === r.restaurantId ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                          {r.name}
                        </button>
                        <p className="pl-5.5 text-xs text-muted-foreground">{r.sessions} conversations</p>
                      </TableCell>
                      <TableCell className="tabular text-right">{talkTime(r.seconds)}</TableCell>
                      <TableCell className="tabular text-right text-xs">
                        {thousands(r.textInTokens + r.audioInTokens + r.imageInTokens)} / {thousands(r.textOutTokens + r.audioOutTokens)}
                      </TableCell>
                      <TableCell className="tabular text-right">{formatMoney(r.googlePaise)}</TableCell>
                      <TableCell className="tabular text-right font-semibold">{formatMoney(r.chargePaise)}</TableCell>
                    </TableRow>
                    {open === r.restaurantId && <Sessions restaurantId={r.restaurantId} month={month} />}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <Pricing />
    </div>
  );
}

function Sessions({ restaurantId, month }: { restaurantId: number; month: string }) {
  const { data, error } = useApi<VoiceSessionUsage[]>(`/platform/voice/usage/${restaurantId}?month=${month}`);
  return (
    <TableRow className="bg-muted/40 hover:bg-muted/40">
      <TableCell colSpan={5} className="whitespace-normal">
        {error && <ErrorNote>{error}</ErrorNote>}
        <ul className="max-h-72 space-y-1 overflow-y-auto pl-5.5 text-sm">
          {(data ?? []).map((s) => (
            <li key={s.id} className="flex flex-wrap gap-x-4">
              <span className="tabular w-40">{new Date(s.startedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
              <span className="w-32 truncate">{s.by ?? "Removed login"}</span>
              <span className="tabular w-24">{talkTime(s.seconds)}</span>
              <span className="tabular w-20 text-muted-foreground">{s.turns} {s.turns === 1 ? "reply" : "replies"}</span>
              <span className="tabular">
                {formatMoney(s.googlePaise)} + {s.marginPercent}% = <strong>{formatMoney(s.chargePaise)}</strong>
              </span>
            </li>
          ))}
        </ul>
      </TableCell>
    </TableRow>
  );
}

const FIELDS: { key: keyof Omit<VoicePricing, "updatedAt">; label: string }[] = [
  { key: "marginPercent", label: "Your margin (%)" },
  { key: "usdInr", label: "Rupees per US dollar" },
  { key: "textInUsd", label: "Google: text in ($ per 1M tokens)" },
  { key: "audioInUsd", label: "Google: audio in ($ per 1M tokens)" },
  { key: "imageInUsd", label: "Google: photos in ($ per 1M tokens)" },
  { key: "textOutUsd", label: "Google: text and thinking out ($ per 1M)" },
  { key: "audioOutUsd", label: "Google: audio out ($ per 1M tokens)" },
];

function Pricing() {
  const { data, error } = useApi<VoicePricing>("/platform/voice/pricing");
  return (
    <section className="mt-8 rounded-lg border bg-card p-4">
      <h2 className="text-lg font-semibold">Voice pricing</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Restaurants are billed Google's cost plus your margin. Changes apply to conversations from now on; past ones keep the prices they
        happened at. Google lists audio at about $0.005 a minute heard and $0.018 a minute spoken, and each reply also counts the
        conversation so far.
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {data && <PricingForm key={data.updatedAt} saved={data} />}
    </section>
  );
}

function PricingForm({ saved }: { saved: VoicePricing }) {
  const toText = (p: VoicePricing) => Object.fromEntries(FIELDS.map((f) => [f.key, String(p[f.key])]));
  const [form, setForm] = useState(() => toText(saved));
  const [base, setBase] = useState(() => toText(saved));
  const [busy, setBusy] = useState(false);
  const changed = FIELDS.some((f) => form[f.key] !== base[f.key]);
  const valid = FIELDS.every((f) => form[f.key]!.trim() !== "" && Number(form[f.key]) >= 0);

  async function save() {
    setBusy(true);
    try {
      const next = await api<VoicePricing>("/platform/voice/pricing", { method: "PUT", body: Object.fromEntries(FIELDS.map((f) => [f.key, Number(form[f.key])])) });
      setForm(toText(next));
      setBase(toText(next));
      toast.success(`Saved. New conversations are billed at cost plus ${next.marginPercent}%.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map((f) => (
          <FormField key={f.key} label={f.label} htmlFor={`price-${f.key}`}>
            <Input id={`price-${f.key}`} type="number" min="0" step="any" inputMode="decimal" value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
          </FormField>
        ))}
      </div>
      <Button className="mt-4" disabled={busy || !changed || !valid}>
        Save pricing
      </Button>
    </form>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold">{value}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}
