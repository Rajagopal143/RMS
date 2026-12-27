import { useState } from "react";
import { CircleDollarSign, Download, Pencil, PiggyBank, Plus, Tags, Trash2, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { Reveal } from "@workspace/ui/components/motion";
import { cn } from "@workspace/ui/lib/utils";
import {
  api,
  EXPENSE_PAYMENT_MODES,
  money,
  moneyWhole,
  TAG_COLORS,
  type Expense,
  type ExpensePaymentMode,
  type ExpenseSummary,
  type ExpenseTag,
} from "@workspace/shared";
import { useSession } from "../lib/session";
import { cleanAmount, dayLabel, isSavedRange, resolveRange, todayIso, toPaise, toRupees, useApi, usePersisted, useUrlAction, type SavedRange } from "../lib/hooks";
import { confirmAction } from "../lib/confirm";
import { downloadCsv } from "../lib/csv";
import { DateRangePicker } from "../components/date-range";
import { Chip, ColorDot, EmptyState, ErrorNote, FormField, PageHeader, SearchInput, Segmented, StatCard, TableSkeleton } from "../components/bits";

const UNTAGGED = "#8a96b3";
/** The most entries the server sends for one period. */
const LIST_LIMIT = 500;

interface Draft {
  id?: number;
  amount: string;
  spentOn: string;
  tagId: number | null;
  vendor: string;
  note: string;
  paymentMode: ExpensePaymentMode;
}

export function ExpensesPage() {
  const { user } = useSession();
  const isManager = user?.role === "owner" || user?.role === "manager";
  const [saved, setSaved] = usePersisted<SavedRange>("expenses.range", { preset: "month" }, isSavedRange);
  const range = resolveRange(saved);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [managingTags, setManagingTags] = useState(false);
  const [busy, setBusy] = useState(false);

  const qs = `from=${range.from}&to=${range.to}`;
  const tags = useApi<ExpenseTag[]>("/expense-tags");
  const list = useApi<Expense[]>(`/expenses?${qs}${tagFilter ? `&tagId=${tagFilter}` : ""}`);
  const summary = useApi<ExpenseSummary>(isManager ? `/expenses/summary?${qs}` : null);

  const tagOf = (id: number | null) => tags.data?.find((t) => t.id === id);
  const refresh = () => Promise.all([list.reload(), summary.reload()]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    const body = {
      amount: toPaise(draft.amount),
      spentOn: draft.spentOn,
      tagId: draft.tagId,
      vendor: draft.vendor || null,
      note: draft.note || null,
      paymentMode: draft.paymentMode,
    };
    try {
      if (draft.id) await api(`/expenses/${draft.id}`, { method: "PATCH", body });
      else await api("/expenses", { method: "POST", body });
      toast.success(draft.id ? "Expense saved" : `Added ${money(body.amount)} expense`);
      setDraft(null);
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(e: Expense) {
    if (!(await confirmAction({ title: `Delete this ${money(e.amount)} expense?`, description: `${e.vendor ?? tagOf(e.tagId)?.name ?? "Untagged"}, ${dayLabel(e.spentOn, true)}. This can't be undone.`, confirmLabel: "Delete expense", destructive: true }))) return;
    await api(`/expenses/${e.id}`, { method: "DELETE" }).catch((err) => toast.error(err.message));
    await refresh();
  }

  const newDraft = (): Draft => ({ amount: "", spentOn: todayIso(), tagId: tagFilter ?? tags.data?.[0]?.id ?? null, vendor: "", note: "", paymentMode: "cash" });
  useUrlAction("new", () => setDraft(newDraft()));

  const q = query.trim().toLowerCase();
  const entries = (list.data ?? []).filter((e) => !q || [e.vendor, e.note, e.addedBy, tagOf(e.tagId)?.name].some((t) => t?.toLowerCase().includes(q)));
  const entriesTotal = entries.reduce((s, e) => s + e.amount, 0);

  function exportCsv() {
    downloadCsv(`rms-expenses-${range.from}-to-${range.to}.csv`, [
      ["Date", "Tag", "Paid to", "Note", "Paid by", "Added by", "Amount (₹)"],
      ...entries.map((e) => [e.spentOn, tagOf(e.tagId)?.name ?? "Untagged", e.vendor, e.note, e.paymentMode?.toUpperCase(), e.addedBy, e.amount / 100]),
    ]);
  }

  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Record what the restaurant spends and tag each expense, like Vegetables, Gas or Salary, to see where the money goes."
        actions={
          <>
            <DateRangePicker value={saved} onChange={setSaved} />
            <Button variant="outline" onClick={() => setManagingTags(true)}>
              <Tags /> Tags
            </Button>
            <Button onClick={() => setDraft(newDraft())}>
              <Plus /> Add expense
            </Button>
          </>
        }
      />

      {summary.data && (
        <>
          <div className={cn("grid gap-3 transition-opacity sm:grid-cols-3 sm:gap-4", summary.loading && "opacity-60")}>
            <StatCard label="Sales" icon={CircleDollarSign} value={summary.data.sales} format={moneyWhole} footer="Not counting cancelled orders" />
            <StatCard label="Expenses" icon={Wallet} value={summary.data.total} format={moneyWhole} footer={`${summary.data.byTag.reduce((n, t) => n + t.count, 0)} entries`} />
            <StatCard tone="navy" label={summary.data.net < 0 ? "Loss" : "Profit"} icon={PiggyBank} value={Math.abs(summary.data.net)} format={moneyWhole} footer="Sales minus expenses" />
          </div>
          <SpendByTag summary={summary.data} tagOf={tagOf} selected={tagFilter} onSelect={setTagFilter} />
        </>
      )}

      <div className="mt-8 mb-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-1 text-lg font-semibold">Entries</h2>
        {list.data && (
          <span className="text-sm text-muted-foreground">
            {entries.length} · <span className="tabular">{money(entriesTotal)}</span>
          </span>
        )}
        {tagFilter !== null && (
          <button onClick={() => setTagFilter(null)} className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-0.5 text-sm">
            <span className="size-2.5 rounded-full" style={{ background: tagOf(tagFilter)?.color }} />
            {tagOf(tagFilter)?.name}
            <X className="size-3.5" aria-label="Clear tag filter" />
          </button>
        )}
        <div className="flex gap-2 max-sm:w-full sm:ml-auto">
          <SearchInput className="flex-1 sm:w-64" placeholder="Search entries" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button variant="outline" onClick={exportCsv} disabled={entries.length === 0}>
            <Download /> Export
          </Button>
        </div>
      </div>
      {list.error && <ErrorNote onRetry={() => void list.reload()}>{list.error}</ErrorNote>}
      {!list.data && list.loading && <TableSkeleton />}
      {list.data && list.data.length > 0 && entries.length === 0 && (
        <EmptyState title="No entries match" action={<Button variant="outline" onClick={() => setQuery("")}>Clear search</Button>}>
          Search looks at who was paid, notes, tags and who added the entry.
        </EmptyState>
      )}
      {list.data && list.data.length === 0 && (
        <EmptyState title="No expenses in this period" icon={Wallet} action={<Button onClick={() => setDraft(newDraft())}>Add expense</Button>}>
          Record purchases and bills as they happen so your net profit stays accurate.
        </EmptyState>
      )}
      {entries.length > 0 && (
        <div className={cn("panel overflow-hidden transition-opacity", list.loading && "opacity-60")}>
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Tag</TableHead>
                <TableHead>Paid to / note</TableHead>
                <TableHead>Paid by</TableHead>
                <TableHead>Added by</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                {isManager && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => {
                const tag = tagOf(e.tagId);
                return (
                  <TableRow key={e.id}>
                    <TableCell data-label="Date" className="tabular text-sm">{dayLabel(e.spentOn)}</TableCell>
                    <TableCell data-label="Tag">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full" style={{ background: tag?.color ?? UNTAGGED }} />
                        {tag?.name ?? <span className="text-muted-foreground">Untagged</span>}
                      </span>
                    </TableCell>
                    <TableCell data-label="Paid to" className="max-w-72">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{e.vendor ?? "—"}</span>
                        {e.note && <span className="block truncate text-xs text-muted-foreground">{e.note}</span>}
                      </span>
                    </TableCell>
                    <TableCell data-label="Paid by" className="text-sm uppercase">{e.paymentMode ?? "—"}</TableCell>
                    <TableCell data-label="Added by" className="text-sm text-muted-foreground">{e.addedBy ?? "—"}</TableCell>
                    <TableCell data-label="Amount" className="tabular text-right font-semibold">{money(e.amount)}</TableCell>
                    {isManager && (
                      <TableCell className="text-right">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8"
                          aria-label="Edit expense"
                          onClick={() =>
                            setDraft({ id: e.id, amount: toRupees(e.amount), spentOn: e.spentOn, tagId: e.tagId, vendor: e.vendor ?? "", note: e.note ?? "", paymentMode: e.paymentMode ?? "cash" })
                          }
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="size-8 text-danger-ink" aria-label="Delete expense" onClick={() => remove(e)}>
                          <Trash2 className="size-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {(list.data?.length ?? 0) >= LIST_LIMIT && <p className="mt-3 text-sm text-muted-foreground">Showing the latest {LIST_LIMIT} entries. Pick a shorter period to see the rest.</p>}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit expense" : "Add expense"}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Amount (₹)" htmlFor="x-amount">
                  <Input id="x-amount" autoFocus inputMode="decimal" className="text-lg font-semibold tabular" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: cleanAmount(e.target.value) })} />
                </FormField>
                <FormField label="Date" htmlFor="x-date">
                  <Input id="x-date" type="date" max={todayIso()} value={draft.spentOn} onChange={(e) => setDraft({ ...draft, spentOn: e.target.value })} />
                </FormField>
              </div>
              <FormField label="Tag">
                <div className="flex flex-wrap gap-1.5">
                  {(tags.data ?? []).map((t) => (
                    <Chip key={t.id} on={draft.tagId === t.id} onClick={() => setDraft({ ...draft, tagId: t.id })}>
                      <ColorDot color={t.color} />
                      {t.name}
                    </Chip>
                  ))}
                  <button type="button" onClick={() => setManagingTags(true)} className="min-h-9 rounded-full border border-dashed border-input px-3.5 py-1 text-sm sm:min-h-8 text-muted-foreground hover:text-foreground">
                    + New tag
                  </button>
                </div>
              </FormField>
              <FormField label="Paid to" htmlFor="x-vendor">
                <Input id="x-vendor" placeholder="e.g. Koyambedu market" value={draft.vendor} onChange={(e) => setDraft({ ...draft, vendor: e.target.value })} />
              </FormField>
              <FormField label="Note" htmlFor="x-note">
                <Input id="x-note" placeholder="Optional" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
              </FormField>
              <FormField label="Paid by">
                <Segmented id="expense-payment" label="Paid by" value={draft.paymentMode} onChange={(paymentMode) => setDraft({ ...draft, paymentMode })} options={EXPENSE_PAYMENT_MODES.map((m) => ({ value: m, label: m === "upi" ? "UPI" : m[0]!.toUpperCase() + m.slice(1) }))} />
              </FormField>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy || !toPaise(draft?.amount ?? "")}>
              {draft?.id ? "Save expense" : "Add expense"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {managingTags && (
        <TagManager
          tags={tags.data ?? []}
          canEdit={isManager}
          onClose={() => setManagingTags(false)}
          onChanged={async (created) => {
            await Promise.all([tags.reload(), refresh()]);
            if (created && draft) setDraft({ ...draft, tagId: created.id });
          }}
        />
      )}
    </div>
  );
}

/** Part-to-whole: one stacked bar of spend by tag, with a labelled legend that doubles as the table view. */
function SpendByTag({
  summary,
  tagOf,
  selected,
  onSelect,
}: {
  summary: ExpenseSummary;
  tagOf: (id: number | null) => ExpenseTag | undefined;
  selected: number | null;
  onSelect: (id: number | null) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (summary.total === 0) return null;
  const rows = summary.byTag.map((r) => ({ ...r, tag: tagOf(r.tagId), share: r.total / summary.total }));
  const hovered = hover === null ? null : rows[hover];

  return (
    <Reveal className="panel mt-5 p-5">
      <h2 className="font-semibold">Spend by tag</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">Pick a tag to see only its entries</p>
      <div className="relative mt-3">
        <div className="flex h-7 gap-[2px] overflow-hidden rounded" role="img" aria-label="Share of spend by tag">
          {rows.map((r, i) => (
            <button
              key={r.tagId ?? "none"}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              onClick={() => r.tagId !== null && onSelect(selected === r.tagId ? null : r.tagId)}
              className={cn("h-full min-w-1 transition-opacity first:rounded-l last:rounded-r", selected !== null && selected !== r.tagId && "opacity-35")}
              style={{ flexGrow: r.total, flexBasis: 0, background: r.tag?.color ?? UNTAGGED }}
              aria-label={`${r.tag?.name ?? "Untagged"}: ${money(r.total)}`}
            />
          ))}
        </div>
        {hovered && (
          <div className="pointer-events-none absolute top-9 z-10 rounded-xl border bg-popover px-3 py-2 text-sm shadow-float" style={{ left: `${Math.min(80, rows.slice(0, hover!).reduce((s, r) => s + r.share, 0) * 100)}%` }}>
            <p className="font-semibold">{hovered.tag?.name ?? "Untagged"}</p>
            <p className="tabular">
              {money(hovered.total)} · {(hovered.share * 100).toFixed(1)}%
            </p>
            <p className="text-xs text-muted-foreground">
              {hovered.count} {hovered.count === 1 ? "entry" : "entries"}
            </p>
          </div>
        )}
      </div>
      <div className="mt-4 grid gap-x-8 sm:grid-cols-2">
        {rows.map((r) => (
          <button
            key={r.tagId ?? "none"}
            onClick={() => r.tagId !== null && onSelect(selected === r.tagId ? null : r.tagId)}
            className={cn("flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-left text-sm transition-colors hover:bg-muted", selected === r.tagId && "font-semibold")}
          >
            <span className="size-3 shrink-0 rounded-sm" style={{ background: r.tag?.color ?? UNTAGGED }} />
            <span className="flex-1">{r.tag?.name ?? "Untagged"}</span>
            <span className="text-xs text-muted-foreground">{r.count}×</span>
            <span className="tabular w-12 text-right text-muted-foreground">{Math.round(r.share * 100)}%</span>
            <span className="tabular w-28 text-right">{money(r.total)}</span>
          </button>
        ))}
      </div>
    </Reveal>
  );
}

function TagManager({
  tags,
  canEdit,
  onClose,
  onChanged,
}: {
  tags: ExpenseTag[];
  canEdit: boolean;
  onClose: () => void;
  onChanged: (created?: ExpenseTag) => Promise<void>;
}) {
  const nextColor = TAG_COLORS[tags.length % TAG_COLORS.length]!;
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(nextColor);
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);

  async function add() {
    try {
      const created = await api<ExpenseTag>("/expense-tags", { method: "POST", body: { name, color } });
      setName("");
      setColor(TAG_COLORS[(tags.length + 1) % TAG_COLORS.length]!);
      await onChanged(created);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function rename() {
    if (!editing) return;
    try {
      await api(`/expense-tags/${editing.id}`, { method: "PATCH", body: { name: editing.name } });
      setEditing(null);
      await onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function remove(t: ExpenseTag) {
    if (!(await confirmAction({ title: `Delete the ${t.name} tag?`, description: "Its expenses stay, marked Untagged.", confirmLabel: "Delete tag", destructive: true }))) return;
    await api(`/expense-tags/${t.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
    await onChanged();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Expense tags</DialogTitle>
        </DialogHeader>
        <div className="space-y-1">
          {tags.length === 0 && <p className="text-sm text-muted-foreground">No tags yet. Add one for each kind of spending.</p>}
          {tags.map((t) => (
            <div key={t.id} className="flex items-center gap-2.5 rounded-md px-1 py-1.5 hover:bg-muted/50">
              <span className="size-3 rounded-sm" style={{ background: t.color }} />
              {editing?.id === t.id ? (
                <Input className="h-8" autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && rename()} onBlur={rename} />
              ) : (
                <span className="flex-1 text-sm">{t.name}</span>
              )}
              {canEdit && editing?.id !== t.id && (
                <>
                  <Button size="icon" variant="ghost" className="size-7" onClick={() => setEditing({ id: t.id, name: t.name })} aria-label={`Rename ${t.name}`}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" className="size-7 text-danger-ink" onClick={() => remove(t)} aria-label={`Delete ${t.name}`}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="grid gap-2 border-t pt-4">
          <FormField label="New tag" htmlFor="t-name">
            <Input id="t-name" placeholder="e.g. Dairy" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && add()} />
          </FormField>
          <div className="flex flex-wrap gap-2.5">
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={cn("size-8 rounded-full ring-offset-2 transition-transform hover:scale-110", color === c && "ring-2 ring-navy")}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
              />
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
          <Button onClick={add} disabled={!name.trim()}>
            Add tag
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
