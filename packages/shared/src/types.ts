export const ROLES = ["super_admin", "owner", "manager", "cashier", "cook", "packer", "waiter"] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES = ["manager", "cashier", "waiter", "cook", "packer"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ORDER_TYPES = ["dine_in", "takeaway"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

/**
 * placed/cooking: in the kitchen · packing: takeaway ready to pack ·
 * serving: dine-in food ready for the waiter · served: all food at the table, awaiting the bill.
 */
export type OrderStatus = "placed" | "cooking" | "packing" | "serving" | "served" | "completed" | "cancelled";
export type ItemStatus = "pending" | "cooking" | "done" | "served";

export const PRINTER_CONNECTIONS = ["usb", "network", "bluetooth"] as const;
export type PrinterConnection = (typeof PRINTER_CONNECTIONS)[number];
export type PrinterPurpose = "kot" | "bill";

export const PAYMENT_MODES = ["cash", "upi", "card"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export interface SessionUser {
  id: number;
  name: string;
  email: string | null;
  /** What staff sign in with. */
  username: string | null;
  role: Role;
  restaurantId: number | null;
  /** For cooks: the food categories they cook. */
  categoryIds: number[];
  restaurant?: Restaurant | null;
  /** Owners who run more than one shop: every shop they can switch to (empty otherwise). */
  shops?: { id: number; name: string }[];
}

export interface Plan {
  id: number;
  name: string;
  price: number;
  durationDays: number;
  maxStaff: number;
  isActive: boolean;
}

export interface Subscription {
  id: number;
  restaurantId: number;
  planId: number;
  planName?: string;
  startsAt: string;
  endsAt: string;
  status: "active" | "expired" | "cancelled";
  amount: number;
}

export interface Restaurant {
  id: number;
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface RestaurantSummary extends Restaurant {
  ownerEmail: string | null;
  ownerName: string | null;
  /** Owners whose login is another shop but who also run this one. */
  linkedOwners?: { id: number; name: string; login: string | null }[];
  /** The owner whose login belongs to this restaurant. */
  owner?: { id: number; name: string; email: string | null; username: string | null } | null;
  subscription: Subscription | null;
}

/** Food category; also decides which cooks see a food on their kitchen screen. */
export interface Category {
  id: number;
  name: string;
  color: string;
  sortOrder: number;
}

export interface MenuItem {
  id: number;
  /** The dish's number in the restaurant, typed on the Billing page to find it. */
  code: number | null;
  name: string;
  price: number;
  isVeg: boolean;
  isAvailable: boolean;
  categoryId: number | null;
}

export interface DiningTable {
  id: number;
  name: string;
  seats: number;
  sortOrder: number;
  isActive: boolean;
}

/** A table with its open bills, oldest first. Empty while nobody is sitting there. */
export interface TableStatus extends DiningTable {
  orders: Order[];
}


export interface Printer {
  id: number;
  name: string;
  connection: PrinterConnection;
  address: string;
  /** Millimetres. 58 and 80 are the usual rolls, but any width can be set. */
  paperWidth: number;
  /** Bill length in millimetres; null means as long as the bill needs. */
  paperHeight: number | null;
  purpose: PrinterPurpose;
  /** For KOT printers: the categories whose foods it prints. */
  categoryIds: number[];
  isActive: boolean;
}

export interface StaffMember {
  id: number;
  name: string;
  email: string | null;
  /** What staff sign in with. */
  username: string | null;
  role: Role;
  categoryIds: number[];
  isActive: boolean;
}

export interface OrderItem {
  id: number;
  orderId: number;
  menuItemId: number | null;
  categoryId: number | null;
  name: string;
  price: number;
  qty: number;
  notes: string | null;
  status: ItemStatus;
  round: number;
  startedAt: string | null;
  doneAt: string | null;
  servedAt: string | null;
  /** When this food was ordered. */
  createdAt: string;
}

export interface Order {
  id: number;
  orderNo: number;
  type: OrderType;
  status: OrderStatus;
  tableId: number | null;
  tableNo: string | null;
  billLabel: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  notes: string | null;
  subtotal: number;
  /** Always 0 now; older bills may still carry tax. */
  tax: number;
  discount: number;
  total: number;
  /** "split" means part cash, part UPI: see paidCash and paidUpi. */
  paymentMode: PaymentMode | "split" | null;
  paidCash: number;
  paidUpi: number;
  createdAt: string;
  completedAt: string | null;
  items: OrderItem[];
}

/** Real-time event pushed over the WebSocket. Clients refetch what they show. */
export interface RealtimeEvent {
  type: "order.created" | "items.added" | "order.updated" | "item.updated";
  restaurantId: number;
  orderId: number;
  orderNo?: number;
  orderType?: OrderType;
  status?: OrderStatus;
  tableName?: string | null;
  billLabel?: string | null;
  /** Items just sent to the kitchen (order.created / items.added). */
  itemIds?: number[];
  /** Role of whoever caused the event, e.g. "waiter". */
  source?: Role;
  categoryIds?: number[];
}

export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  dine_in: "Dine-in",
  takeaway: "Takeaway",
};

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Platform admin",
  owner: "Owner",
  manager: "Manager",
  cashier: "Cashier",
  cook: "Cook",
  packer: "Packing",
  waiter: "Waiter",
};

/** Money is stored in paise. */
export function formatMoney(paise: number, symbol = "₹"): string {
  return `${symbol}${(paise / 100).toFixed(2)}`;
}

export const EXPENSE_PAYMENT_MODES = ["cash", "upi", "card", "bank"] as const;
export type ExpensePaymentMode = (typeof EXPENSE_PAYMENT_MODES)[number];

/**
 * Tag colours, in fixed order: a new tag takes the next slot.
 * Validated for colour-blind separation (dataviz palette check).
 */
export const TAG_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"] as const;

export interface ExpenseTag {
  id: number;
  name: string;
  color: string;
}

export interface Expense {
  id: number;
  tagId: number | null;
  amount: number;
  spentOn: string;
  vendor: string | null;
  note: string | null;
  paymentMode: ExpensePaymentMode | null;
  addedBy?: string | null;
  createdAt: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}

export interface ExpenseSummary {
  total: number;
  sales: number;
  net: number;
  byTag: { tagId: number | null; total: number; count: number }[];
  byDay: { day: string; total: number }[];
}

// ---- Attendance, salaries and profit ----

export type PayType = "monthly" | "daily";
export type AttendanceStatus = "present" | "half" | "absent" | "leave";

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  present: "Present",
  half: "Half day",
  absent: "Absent",
  leave: "Paid leave",
};

export interface AttendanceRecord {
  id: number;
  userId: number;
  day: string;
  status: AttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  note: string | null;
}

export interface AttendanceDayRow {
  userId: number;
  name: string;
  role: Role;
  record: AttendanceRecord | null;
}

export interface SalaryPayment {
  id: number;
  userId: number;
  month: string;
  gross: number;
  bonus: number;
  deduction: number;
  net: number;
  paymentMode: ExpensePaymentMode;
  note: string | null;
  paidAt: string;
}

export interface SalaryRow {
  userId: number;
  name: string;
  role: Role;
  isActive: boolean;
  payType: PayType | null;
  /** Per month or per day, by payType. */
  payRate: number;
  present: number;
  half: number;
  absent: number;
  leave: number;
  /** Days of the month so far with no attendance marked. */
  unmarked: number;
  /** Worked out from attendance; bonus and deductions are added when paying. */
  gross: number;
  payment: SalaryPayment | null;
}

export interface SalarySheet {
  month: string;
  daysInMonth: number;
  rows: SalaryRow[];
  totals: { paid: number; pending: number };
}

export interface MonthlyProfit {
  month: string;
  orders: number;
  sales: number;
  /** All expenses, paid salaries included. */
  expenses: number;
  salariesPaid: number;
  salariesPending: number;
  profit: number;
  profitAfterPending: number;
}

/** Day-by-day figures behind the report charts, oldest first. */
export interface ReportTrend {
  days: { day: string; orders: number; sales: number; expenses: number; profit: number }[];
  /** The last day's sales, by hour of the day. */
  hours: { hour: number; orders: number; sales: number }[];
}

export const monthLabel = (month: string) =>new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

// ---- Voice usage ----

/** Google's prices are US dollars per million tokens. */
export interface VoicePricing {
  marginPercent: number;
  usdInr: number;
  textInUsd: number;
  audioInUsd: number;
  imageInUsd: number;
  textOutUsd: number;
  audioOutUsd: number;
  updatedAt?: string;
}

export interface VoiceTotals {
  sessions: number;
  seconds: number;
  turns: number;
  textInTokens: number;
  audioInTokens: number;
  imageInTokens: number;
  textOutTokens: number;
  audioOutTokens: number;
  googlePaise: number;
  chargePaise: number;
}

export type VoiceRestaurantUsage = VoiceTotals & { restaurantId: number; name: string };
export type VoiceSessionUsage = VoiceTotals & { id: number; startedAt: string; by: string | null; model: string; marginPercent: number };

/** "4 min 05 s" */
export const talkTime = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);
