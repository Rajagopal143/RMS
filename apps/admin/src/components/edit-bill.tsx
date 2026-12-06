/** Add or remove foods on any bill, paid ones included. For the owner, managers and cashiers. */
import { useRef, useState, type ComponentProps } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog";
import { NativeSelect, NativeSelectOption } from "@workspace/ui/components/native-select";
import { api, formatMoney, tableMark, type Order, type OrderItem } from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { announceDataChanged, useApi } from "../lib/hooks";

const STATE: Record<OrderItem["status"], string> = { pending: "To cook", cooking: "Cooking", done: "Ready", served: "Served" };

export function EditBillButton({ orderId, children, ...button }: { orderId: number } & ComponentProps<typeof Button>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" {...button} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto font-sans sm:max-w-lg">{open && <EditBill orderId={orderId} close={() => setOpen(false)} />}</DialogContent>
      </Dialog>
    </>
  );
}

function EditBill({ orderId, close }: { orderId: number; close: () => void }) {
  const { data: setup } = useBootstrap();
  const { data: order, error } = useApi<Order>(`/orders/${orderId}`);
  const [busy, setBusy] = useState(false);
  const [food, setFood] = useState("");
  /** The total when editing began, to say what to collect or give back. */
  const before = useRef<number | null>(null);
  if (order && before.current === null) before.current = order.total;

  async function change(run: () => Promise<unknown>) {
    setBusy(true);
    try {
      await run();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      // Every list on screen, this dialog included, loads the bill again.
      announceDataChanged();
      setBusy(false);
    }
  }
  const setQty = (item: OrderItem, qty: number) => change(() => api(`/orders/${orderId}/items/${item.id}`, { method: "PATCH", body: { qty } }));

  if (!order) {
    return (
      <DialogHeader>
        <DialogTitle>{error ?? "Loading the bill…"}</DialogTitle>
      </DialogHeader>
    );
  }

  const paid = order.paymentMode;
  const difference = order.total - (before.current ?? order.total);
  const closed = order.status === "cancelled";

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Edit bill #{order.orderNo}
          {order.tableNo && ` · table ${tableMark(order.tableNo, order.billLabel)}`}
        </DialogTitle>
        <DialogDescription>
          {closed
            ? "Nothing was left on this bill, so it's closed."
            : paid
              ? "This bill is already paid. Changing it changes the sales figures too."
              : "Foods you add go to the cooks. Changes are saved as you make them."}
        </DialogDescription>
      </DialogHeader>

      <ul className="divide-y">
        {order.items.map((i) => (
          <li key={i.id} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{i.name}</span>
              <span className="block text-xs text-muted-foreground">
                {formatMoney(i.price)} · {STATE[i.status]}
                {i.notes && ` · ${i.notes}`}
              </span>
            </span>
            <Button size="icon" variant="outline" className="size-8" disabled={busy || closed || i.qty <= 1} onClick={() => setQty(i, i.qty - 1)} aria-label={`One fewer ${i.name}`}>
              <Minus />
            </Button>
            <span className="tabular w-6 text-center text-sm font-semibold">{i.qty}</span>
            <Button size="icon" variant="outline" className="size-8" disabled={busy || closed} onClick={() => setQty(i, i.qty + 1)} aria-label={`One more ${i.name}`}>
              <Plus />
            </Button>
            <span className="tabular w-20 text-right text-sm">{formatMoney(i.price * i.qty)}</span>
            <Button
              size="icon"
              variant="ghost"
              className="size-8 text-chili"
              disabled={busy || closed}
              onClick={() => confirm(`Remove ${i.qty} × ${i.name} from bill #${order.orderNo}?`) && setQty(i, 0)}
              aria-label={`Remove ${i.name}`}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>

      {!closed && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!food) return;
            void change(() => api(`/orders/${orderId}/items`, { method: "POST", body: { items: [{ menuItemId: Number(food), qty: 1 }] } })).then(() => setFood(""));
          }}
        >
          <NativeSelect value={food} onChange={(e) => setFood(e.target.value)} aria-label="Food to add" className="flex-1">
            <NativeSelectOption value="">Choose a food to add</NativeSelectOption>
            {setup?.menuItems
              .filter((m) => m.isAvailable)
              .map((m) => (
                <NativeSelectOption key={m.id} value={m.id}>
                  {m.name} · {formatMoney(m.price)}
                </NativeSelectOption>
              ))}
          </NativeSelect>
          <Button type="submit" disabled={busy || !food}>
            <Plus /> Add
          </Button>
        </form>
      )}

      <div className="border-t pt-3">
        <p className="flex justify-between text-lg font-bold">
          <span>Total{order.discount > 0 && ` (after ${formatMoney(order.discount)} off)`}</span>
          <span className="tabular">{formatMoney(order.total)}</span>
        </p>
        {paid && difference !== 0 && (
          <p className={`mt-1 rounded-md px-3 py-2 text-sm font-semibold text-white ${difference > 0 ? "bg-ink" : "bg-chili"}`}>
            {difference > 0 ? `Collect ${formatMoney(difference)} more from the customer.` : `Give ${formatMoney(-difference)} back to the customer.`}
          </p>
        )}
      </div>

      <DialogFooter>
        <Button onClick={close}>Done</Button>
      </DialogFooter>
    </>
  );
}
