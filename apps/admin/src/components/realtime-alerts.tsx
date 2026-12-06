import { toast } from "sonner";
import { api, type Order, type RealtimeEvent, tableMark } from "@workspace/shared";
import { useBootstrap } from "../lib/session";
import { useRealtime } from "../lib/hooks";
import { autoPrintWaiterKot, printOrder } from "../lib/print";

/**
 * The admin app shows no notifications: no pop-ups, no system alerts, no permission prompt.
 * All this does is print waiters' KOTs when this computer is set to.
 */
export function RealtimeAlerts() {
  const { data: setup } = useBootstrap();

  useRealtime(async (e: RealtimeEvent) => {
    const where = e.tableName ? `Table ${tableMark(e.tableName, e.billLabel)}` : `Order #${e.orderNo}`;

    if (e.source === "waiter" && (e.type === "order.created" || e.type === "items.added")) {
      if (autoPrintWaiterKot() && setup && e.itemIds?.length) {
        try {
          const order = await api<Order>(`/orders/${e.orderId}`);
          const results = await printOrder(order, setup, { kot: true, bill: false, itemIds: e.itemIds });
          for (const r of results.filter((r) => !r.ok)) toast.error(`${r.label}: ${r.error}`);
        } catch (err) {
          toast.error(`Couldn't print the KOT for ${where}: ${(err as Error).message}`);
        }
      }
    }
  });

  return null;
}
