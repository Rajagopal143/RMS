import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { api, money, type Subscription } from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { useApi } from "../lib/hooks";
import { FormField, PageHeader } from "../components/bits";
import { cn } from "@workspace/ui/lib/utils";

export function SettingsPage() {
  const { data, reload } = useBootstrap();
  const r = data!.restaurant;
  const [form, setForm] = useState({ name: r.name, phone: r.phone ?? "", address: r.address ?? "", gstin: r.gstin ?? "" });
  const [busy, setBusy] = useState(false);
  const { data: subs } = useApi<Subscription[]>("/subscription");

  async function save() {
    setBusy(true);
    try {
      await api("/restaurant", { method: "PATCH", body: form });
      toast.success("Restaurant details saved");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const current = data!.subscription;
  const daysLeft = current ? Math.ceil((new Date(current.endsAt).getTime() - Date.now()) / 86_400_000) : 0;

  const changed = form.name !== r.name || form.phone !== (r.phone ?? "") || form.address !== (r.address ?? "") || form.gstin !== (r.gstin ?? "");
  const totalDays = current && subs ? Math.max(1, Math.round((new Date(current.endsAt).getTime() - new Date(subs.find((s) => s.endsAt === current.endsAt)?.startsAt ?? current.endsAt).getTime()) / 86_400_000)) : null;
  const soon = daysLeft <= 7;

  return (
    <>
      <PageHeader title="Restaurant" description="These details print at the top of every customer bill." />
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <form
          className="panel grid gap-5 p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <FormField label="Restaurant name" htmlFor="r-name">
            <Input id="r-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Address" htmlFor="r-addr">
            <Input id="r-addr" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </FormField>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField label="Phone" htmlFor="r-phone">
              <Input id="r-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </FormField>
            <FormField label="GSTIN" htmlFor="r-gst">
              <Input id="r-gst" className="uppercase" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
            </FormField>
          </div>
          <div className="flex items-center gap-3 border-t pt-5">
            <Button type="submit" disabled={busy || !changed || !form.name.trim()}>
              {busy ? "Saving…" : "Save details"}
            </Button>
            {changed && <span className="text-sm text-muted-foreground">You have unsaved changes</span>}
          </div>
        </form>

      <aside className="panel overflow-hidden">
        <div className="navy-ground px-6 py-6 text-white">
          <p className="text-sm text-white/70">Subscription</p>
          <p className="mt-0.5 text-2xl font-bold">{current?.planName ?? "None"}</p>
          {current && (
            <>
              <p className={cn("mt-1 text-sm", soon ? "font-semibold text-[#ffb4b9]" : "text-white/80")}>
                {daysLeft} {daysLeft === 1 ? "day" : "days"} left · renew by {new Date(current.endsAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
              </p>
              {totalDays && (
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden>
                  <div className={cn("h-full rounded-full", soon ? "bg-danger" : "bg-teal-bright")} style={{ width: `${Math.min(100, Math.max(2, (daysLeft / totalDays) * 100))}%` }} />
                </div>
              )}
            </>
          )}
        </div>
        <div className="px-6 py-5">
          <p className="mb-2 text-sm font-semibold">History</p>
          {(subs ?? [])
            .slice()
            .reverse()
            .map((s) => (
              <div key={s.id} className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
                <span>
                  {s.planName} · {new Date(s.startsAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}
                </span>
                <span className="tabular">{s.status === "cancelled" ? "Cancelled" : money(s.amount)}</span>
              </div>
            ))}
          <p className="mt-3 text-xs text-muted-foreground">To renew or change plan, contact your RMS provider.</p>
        </div>
      </aside>
    </div>
    </>
  );
}
