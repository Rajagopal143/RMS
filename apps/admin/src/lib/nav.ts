import {
  Building2,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LayoutGrid,
  Plus,
  Printer,
  ReceiptText,
  Settings,
  UserPlus,
  UsersRound,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@workspace/shared";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  /** Second key of the "G then …" shortcut. */
  key: string;
  /** Shown in Help while this page is open. */
  help: string[];
}

const COUNTER: Role[] = ["owner", "manager", "cashier"];
const MANAGERS: Role[] = ["owner", "manager"];

export const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Platform",
    items: [
      {
        to: "/platform/restaurants",
        label: "Restaurants",
        icon: Building2,
        roles: ["super_admin"],
        key: "r",
        help: [
          "Adding a restaurant creates its owner login and its first subscription period in one step.",
          "Renewing adds a period after the current one ends, or from today if it already ended.",
          "Disabling a restaurant locks out everyone who works there until you enable it again.",
        ],
      },
      {
        to: "/platform/plans",
        label: "Plans",
        icon: CreditCard,
        roles: ["super_admin"],
        key: "p",
        help: ["A new price applies only to periods added after you change it.", "Turn a plan off to stop offering it. Restaurants already on it keep it."],
      },
    ],
  },
  {
    heading: "Service",
    items: [
      {
        to: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: MANAGERS,
        key: "d",
        help: [
          "Sales count every order that wasn't cancelled, including table bills that are still open.",
          "Each change compares with the period of the same length just before. If today is included, the earlier period stops at the same time of day.",
          "Customise hides the sections you don't use, on this computer.",
        ],
      },
      {
        to: "/pos",
        label: "Billing",
        icon: ReceiptText,
        roles: COUNTER,
        key: "b",
        help: [
          "Dine-in orders go to the kitchen now and are paid later, from Tables.",
          "Takeaway and delivery are paid here, when you place the order.",
          "Ordering for a table that's already open adds a new round to its bill.",
        ],
      },
      {
        to: "/tables",
        label: "Tables",
        icon: LayoutGrid,
        roles: COUNTER,
        key: "t",
        help: [
          "Pick a table to see its order, take payment and print the bill.",
          "A bill can be settled once nothing on it is still in the kitchen.",
          "Settling or cancelling frees the table.",
        ],
      },
      {
        to: "/orders",
        label: "Orders",
        icon: ClipboardList,
        roles: COUNTER,
        key: "o",
        help: [
          "Live shows open orders moving through the kitchen. History shows every order for the day you pick.",
          "Open an order to reprint its bill or kitchen tickets, or to cancel it.",
          "Completed orders can't be cancelled.",
        ],
      },
      {
        to: "/expenses",
        label: "Expenses",
        icon: Wallet,
        roles: COUNTER,
        key: "e",
        help: ["Tags group your spending, like Vegetables, Gas or Salary.", "Deleting a tag keeps its expenses and marks them Untagged.", "Export downloads the entries you're looking at as a spreadsheet file."],
      },
    ],
  },
  {
    heading: "Setup",
    items: [
      {
        to: "/menu",
        label: "Menu",
        icon: UtensilsCrossed,
        roles: MANAGERS,
        key: "m",
        help: ["A food's category decides which cooks see it.", "Turn Available off when something sells out. It can't be ordered until you turn it back on.", "New prices apply to new orders only."],
      },
      {
        to: "/printers",
        label: "Printers",
        icon: Printer,
        roles: MANAGERS,
        key: "p",
        help: ["Bills print on the bill printer. Kitchen tickets print on every KOT printer that covers a food on the order.", "Printing without a dialog needs the RMS desktop app."],
      },
      {
        to: "/staff",
        label: "Staff",
        icon: UsersRound,
        roles: MANAGERS,
        key: "s",
        help: ["Cooks see only the foods in the categories you give them.", "Turn off Can sign in when someone leaves. Their past orders stay.", "Only the owner can add or change managers."],
      },
      {
        to: "/settings",
        label: "Restaurant",
        icon: Settings,
        roles: ["owner"],
        key: "r",
        help: ["These details print at the top of every customer bill."],
      },
    ],
  },
];

export const navFor = (role: Role) => NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length > 0);

export interface QuickAction {
  label: string;
  to: string;
  icon: LucideIcon;
  roles: Role[];
}

export const QUICK_ACTIONS: QuickAction[] = [
  { label: "New order", to: "/pos", icon: ReceiptText, roles: COUNTER },
  { label: "Add expense", to: "/expenses?new=1", icon: Wallet, roles: COUNTER },
  { label: "Add food", to: "/menu?new=1", icon: Plus, roles: MANAGERS },
  { label: "Add staff login", to: "/staff?new=1", icon: UserPlus, roles: MANAGERS },
  { label: "Add restaurant", to: "/platform/restaurants?new=1", icon: Building2, roles: ["super_admin"] },
  { label: "Add plan", to: "/platform/plans?new=1", icon: CreditCard, roles: ["super_admin"] },
];

/** The search shortcut, as printed on this computer's keyboard. */
export const PALETTE_KEYS = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";
