import type { OrderStatus } from "@workspace/shared";

/** How each order status reads and looks, everywhere it appears. */
export const STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  placed: { label: "In queue", cls: "bg-navy/8 text-foreground ring-1 ring-navy/15 ring-inset" },
  cooking: { label: "Cooking", cls: "bg-warning-soft text-warning-ink" },
  packing: { label: "Ready to pack", cls: "bg-success-soft text-success-ink" },
  serving: { label: "Ready to serve", cls: "bg-success-soft text-success-ink" },
  served: { label: "Awaiting bill", cls: "bg-royal-soft text-royal-strong" },
  completed: { label: "Completed", cls: "bg-mist text-muted-foreground" },
  cancelled: { label: "Cancelled", cls: "bg-danger-soft text-danger-ink" },
};

export const statusLabel = (status: OrderStatus) => STATUS[status].label;
