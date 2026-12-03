import { useState } from "react";
import { Check, LogIn, LogOut, Pencil, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { cn } from "@workspace/ui/lib/utils";
import {
  api,
  ATTENDANCE_LABEL,
  EXPENSE_PAYMENT_MODES,
  formatMoney,
  monthLabel,
  ROLE_LABEL,
  type AttendanceDayRow,
  type AttendanceRecord,
  type AttendanceStatus,
  type ExpensePaymentMode,
  type PayType,
  type Role,
  type SalaryRow,
  type SalarySheet,
} from "@workspace/shared";
import { useSession } from "../lib/session";
import { todayIso, toPaise, toRupees, useApi } from "../lib/hooks";
import { EmptyState, ErrorNote, FormField, PageHeader } from "../components/bits";

const STATUSES: AttendanceStatus[] = ["present", "half", "absent", "leave"];
const STATUS_ON: Record<AttendanceStatus, string> = {
  present: "border-basil bg-basil text-white",
  half: "border-turmeric bg-turmeric text-ink",
  absent: "border-chili bg-chili text-white",
  leave: "border-ink bg-ink text-white",
};

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—");

/** Runs an API change, says how it went, then refreshes. */
async function attempt(change: () => Promise<unknown>, done: string, refresh: () => unknown) {
  try {
    await change();
    toast.success(done);
    await refresh();
    return true;
  } catch (e) {
    toast.error((e as Error).message);
    return false;
  }
}

export function PayrollPage() {
  const { user } = useSession();
  const isManager = user?.role === "owner" || user?.role === "manager";
  const [tab, setTab] = useState<"attendance" | "salaries">("attendance");

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Attendance & salaries"
        description="Mark who came in, work out each month's salary from it and record payments. Paid salaries are added to expenses."
      />
      {user?.role !== "owner" && <MyDay />}
      {isManager && (
        <>
          <div className="mb-5 inline-flex rounded-lg border bg-card p-1" role="tablist">
            {(["attendance", "salaries"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn("rounded-md px-4 py-1.5 text-sm capitalize", tab === t ? "bg-ink font-medium text-white" : "hover:bg-muted")}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "attendance" ? <AttendanceTab myRole={user!.role} /> : <SalariesTab myRole={user!.role} />}
        </>
      )}
    </div>
  );
}

/** Check yourself in and out. */
function MyDay() {
  const { data: record, reload } = useApi<AttendanceRecord | null>("/attendance/me");
  const post = (path: string, done: string) => attempt(() => api(path, { method: "POST" }), done, reload);
  return (
    <section className="mb-6 flex flex-wrap items-center gap-4 rounded-lg border bg-card p-4">
      <div className="mr-auto">
        <h2 className="text-lg font-semibold">My day</h2>
        <p className="text-sm text-muted-foreground">
          {record ? `${ATTENDANCE_LABEL[record.status]} · in ${time(record.checkInAt)} · out ${time(record.checkOutAt)}` : "Not checked in yet today."}
        </p>
      </div>
      <Button onClick={() => post("/attendance/check-in", "Checked in")} disabled={!!record?.checkInAt}>
        <LogIn /> Check in
      </Button>
      <Button variant="outline" onClick={() => post("/attendance/check-out", "Checked out")} disabled={!record?.checkInAt || !!record.checkOutAt}>
        <LogOut /> Check out
      </Button>
    </section>
  );
}

const mayManage = (myRole: Role, target: Role) => myRole === "owner" || target !== "manager";

function AttendanceTab({ myRole }: { myRole: Role }) {
  const [day, setDay] = useState(todayIso());
  const { data: rows, error, reload } = useApi<AttendanceDayRow[]>(`/attendance?day=${day}`);
  const future = day > todayIso();
  const unmarked = (rows ?? []).filter((r) => !r.record && mayManage(myRole, r.role));

  const mark = (userId: number, status: AttendanceStatus) => api("/attendance", { method: "PUT", body: { userId, day, status } });
  const run = (change: () => Promise<unknown>, done: string) => attempt(change, done, reload);

  async function markRest() {
    for (const r of unmarked) await mark(r.userId, "present");
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input type="date" className="w-44" value={day} onChange={(e) => setDay(e.target.value || todayIso())} aria-label="Attendance date" />
        <Button variant="outline" className="ml-auto" disabled={future || unmarked.length === 0} onClick={() => run(markRest, `Marked ${unmarked.length} present`)}>
          <Check /> Mark the rest present
        </Button>
      </div>
      {future && <p className="mb-3 text-sm text-muted-foreground">Only paid leave can be marked ahead of time.</p>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {rows?.length === 0 ? (
        <EmptyState title="No staff yet">Create staff logins first, then mark their attendance here.</EmptyState>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Attendance</TableHead>
                <TableHead>In</TableHead>
                <TableHead>Out</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(rows ?? []).map((r) => (
                <TableRow key={r.userId}>
                  <TableCell>
                    <p className="font-medium">{r.name}</p>
                    <p className="text-xs text-muted-foreground">{ROLE_LABEL[r.role]}</p>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {STATUSES.map((s) => (
                        <button
                          key={s}
                          aria-pressed={r.record?.status === s}
                          disabled={!mayManage(myRole, r.role) || (future && s !== "leave")}
                          onClick={() => run(() => mark(r.userId, s), `${r.name}: ${ATTENDANCE_LABEL[s]}`)}
                          className={cn("rounded-full border px-3 py-1 text-xs disabled:opacity-40", r.record?.status === s ? STATUS_ON[s] : "bg-card hover:border-ink/40")}
                        >
                          {ATTENDANCE_LABEL[s]}
                        </button>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="tabular text-sm">{time(r.record?.checkInAt ?? null)}</TableCell>
                  <TableCell className="tabular text-sm">{time(r.record?.checkOutAt ?? null)}</TableCell>
                  <TableCell className="text-right">
                    {r.record && mayManage(myRole, r.role) && (
                      <Button size="sm" variant="ghost" onClick={() => run(() => api(`/attendance?userId=${r.userId}&day=${day}`, { method: "DELETE" }), "Attendance cleared")}>
                        Clear
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

const payText = (r: SalaryRow) => (r.payType ? `${formatMoney(r.payRate)} / ${r.payType === "monthly" ? "month" : "day"}` : "Not set");

/** "12 present, 1 half, 2 absent": only what happened. */
const days = (r: SalaryRow) =>
  (["present", "half", "absent", "leave"] as const)
    .filter((k) => r[k] > 0)
    .map((k) => `${r[k]} ${k}`)
    .join(", ") || "Nothing marked";

function SalariesTab({ myRole }: { myRole: Role }) {
  const thisMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const { data: sheet, error, reload } = useApi<SalarySheet>(`/salaries?month=${month}`);
  const [setting, setSetting] = useState<SalaryRow | null>(null);
  const [paying, setPaying] = useState<SalaryRow | null>(null);

  async function undo(r: SalaryRow) {
    if (!confirm(`Undo ${r.name}'s ${monthLabel(month)} payment of ${formatMoney(r.payment!.net)}? Its expense is removed too.`)) return;
    await attempt(() => api(`/salaries/payments/${r.payment!.id}`, { method: "DELETE" }), "Payment undone", reload);
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input type="month" className="w-48" value={month} max={thisMonth} onChange={(e) => setMonth(e.target.value || thisMonth)} aria-label="Salary month" />
        {sheet && (
          <p className="ml-auto text-sm">
            Paid <span className="tabular font-semibold text-basil">{formatMoney(sheet.totals.paid)}</span>
            <span className="mx-2 text-muted-foreground">·</span>
            Still to pay <span className="tabular font-semibold text-chili">{formatMoney(sheet.totals.pending)}</span>
          </p>
        )}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {sheet?.rows.length === 0 ? (
        <EmptyState title="No staff yet">Create staff logins first, then set their salaries here.</EmptyState>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Salary rate</TableHead>
                <TableHead>Attendance</TableHead>
                <TableHead className="text-right">Earned</TableHead>
                <TableHead>Payment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(sheet?.rows ?? []).map((r) => (
                <TableRow key={r.userId}>
                  <TableCell>
                    <p className="font-medium">{r.name}</p>
                    <p className="text-xs text-muted-foreground">{ROLE_LABEL[r.role]}</p>
                  </TableCell>
                  <TableCell>
                    <button
                      className="inline-flex items-center gap-1.5 text-sm hover:underline disabled:no-underline"
                      disabled={!mayManage(myRole, r.role)}
                      onClick={() => setSetting(r)}
                    >
                      <span className={cn("tabular", !r.payType && "font-semibold text-chili")}>{payText(r)}</span>
                      {mayManage(myRole, r.role) && <Pencil className="size-3.5 text-muted-foreground" />}
                    </button>
                  </TableCell>
                  <TableCell className="tabular text-xs">
                    {days(r)}
                    {r.unmarked > 0 && <p className="text-chili">{r.unmarked} {r.unmarked === 1 ? "day" : "days"} not marked</p>}
                  </TableCell>
                  <TableCell className="tabular text-right">{r.payment ? formatMoney(r.payment.gross) : r.payType ? formatMoney(r.gross) : "—"}</TableCell>
                  <TableCell>
                    {r.payment ? (
                      <div className="flex items-center gap-2">
                        <div className="text-sm">
                          <span className="rounded-full bg-basil-soft px-2 py-0.5 text-xs font-semibold text-basil">Paid</span>
                          <span className="tabular ml-2 font-medium">{formatMoney(r.payment.net)}</span>
                          <p className="text-xs text-muted-foreground">
                            {new Date(r.payment.paidAt).toLocaleDateString("en-IN")} · {r.payment.paymentMode.toUpperCase()}
                          </p>
                        </div>
                        {mayManage(myRole, r.role) && (
                          <Button size="icon" variant="ghost" className="size-8" aria-label={`Undo ${r.name}'s payment`} onClick={() => undo(r)}>
                            <Undo2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    ) : (
                      <Button size="sm" disabled={!r.payType || !mayManage(myRole, r.role)} onClick={() => setPaying(r)}>
                        Pay
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="mt-3 max-w-3xl text-xs text-muted-foreground">
        Monthly salary: the full amount, less one day's pay for each absence and half a day for each half day; unmarked days are paid. Daily
        wage: paid for days marked present, half for half days. Paid leave counts for monthly salaries only.
      </p>
      {setting && <PaySettings row={setting} onClose={() => setSetting(null)} onSaved={reload} />}
      {paying && <PayDialog row={paying} month={month} onClose={() => setPaying(null)} onPaid={reload} />}
    </>
  );
}

function PaySettings({ row, onClose, onSaved }: { row: SalaryRow; onClose: () => void; onSaved: () => unknown }) {
  const [payType, setPayType] = useState<PayType>(row.payType ?? "monthly");
  const [rate, setRate] = useState(row.payRate ? toRupees(row.payRate) : "");
  async function save() {
    const ok = await attempt(
      () => api(`/salaries/pay-settings/${row.userId}`, { method: "PUT", body: { payType, payRate: toPaise(rate) } }),
      `${row.name}'s salary saved`,
      onSaved,
    );
    if (ok) onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row.name}'s salary</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Paid" htmlFor="pay-type">
            <NativeSelect id="pay-type" className="w-full" value={payType} onChange={(e) => setPayType(e.target.value as PayType)}>
              <NativeSelectOption value="monthly">Per month</NativeSelectOption>
              <NativeSelectOption value="daily">Per day worked</NativeSelectOption>
            </NativeSelect>
          </FormField>
          <FormField label="Amount (₹)" htmlFor="pay-rate">
            <Input id="pay-rate" type="number" min="0" inputMode="decimal" autoFocus value={rate} onChange={(e) => setRate(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={toPaise(rate) <= 0}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayDialog({ row, month, onClose, onPaid }: { row: SalaryRow; month: string; onClose: () => void; onPaid: () => unknown }) {
  const [bonus, setBonus] = useState("");
  const [deduction, setDeduction] = useState("");
  const [mode, setMode] = useState<ExpensePaymentMode>("cash");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const net = row.gross + toPaise(bonus) - toPaise(deduction);

  async function pay() {
    setBusy(true);
    const ok = await attempt(
      () =>
        api("/salaries/pay", {
          method: "POST",
          body: { userId: row.userId, month, bonus: toPaise(bonus), deduction: toPaise(deduction), paymentMode: mode, note: note || null },
        }),
      `Paid ${row.name} ${formatMoney(net)}`,
      onPaid,
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pay {row.name}</DialogTitle>
          <DialogDescription>
            {monthLabel(month)} · {payText(row)} · {days(row)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <p className="flex justify-between text-sm">
            <span>Earned from attendance</span>
            <span className="tabular">{formatMoney(row.gross)}</span>
          </p>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Bonus (₹)" htmlFor="pay-bonus">
              <Input id="pay-bonus" type="number" min="0" inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} />
            </FormField>
            <FormField label="Advance or deduction (₹)" htmlFor="pay-ded">
              <Input id="pay-ded" type="number" min="0" inputMode="decimal" value={deduction} onChange={(e) => setDeduction(e.target.value)} />
            </FormField>
            <FormField label="Paid by" htmlFor="pay-mode">
              <NativeSelect id="pay-mode" className="w-full" value={mode} onChange={(e) => setMode(e.target.value as ExpensePaymentMode)}>
                {EXPENSE_PAYMENT_MODES.map((m) => (
                  <NativeSelectOption key={m} value={m}>
                    {m.toUpperCase()}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Note" htmlFor="pay-note">
              <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </FormField>
          </div>
          <p className="flex justify-between border-t pt-3 text-lg font-semibold">
            <span>To pay</span>
            <span className="tabular">{formatMoney(Math.max(0, net))}</span>
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={pay} disabled={busy || net <= 0}>
            Mark as paid
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
