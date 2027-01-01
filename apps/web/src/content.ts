import { BarChart3, ChefHat, ClipboardList, LayoutDashboard, LayoutGrid, PackageCheck, Printer, ReceiptText, Smartphone, Users, UtensilsCrossed, Wallet, type LucideIcon } from "lucide-react";
import { SCREENS, type Screen } from "./components/screens";

export interface Feature {
  id: string;
  name: string;
  icon: LucideIcon;
  /** One short line for menus. */
  hint: string;
  title: string;
  text: string;
  /** Every line is something the product does today. */
  more: string[];
  screen: Screen;
}

const feature = (id: string, name: string, icon: LucideIcon, hint: string, title: string, text: string, screen: Screen, more: string[]): Feature => ({ id, name, icon, hint, title, text, screen, more });

export const FEATURES = {
  pos: feature("pos", "POS and billing", ReceiptText, "Dine-in, takeaway and delivery", "Every bill on one screen", "Tap the foods, choose how the guest is paying and print.", SCREENS.billing, [
    "Cash, UPI and card on every bill",
    "Discounts, and notes on any food",
    "Find a dish by name or by category",
  ]),
  orders: feature("orders", "Orders", ClipboardList, "Queued, cooking and ready", "See what's moving and what's stuck", "Open orders sit in three groups: in queue, cooking and ready.", SCREENS.orders, [
    "Each food's progress inside the order",
    "Reprint a kitchen ticket or a bill",
    "Past orders by date, with a spreadsheet export",
  ]),
  kitchen: feature("kitchen", "Kitchen display", ChefHat, "A screen for each cook", "Each cook sees their own foods", "Oldest order first. Press Start, then Done, and the waiter knows.", SCREENS.kitchen, [
    "Tickets turn red after 15 minutes",
    "A running total of each food to cook",
    "A chime for every new order",
  ]),
  packing: feature("packing", "Packing", PackageCheck, "Checked before it leaves", "Tick every item before the bag leaves", "Takeaway and delivery orders arrive here as soon as every cook is done.", SCREENS.packing, [
    "Customer name and address on the slip",
    "See what is still in the kitchen",
    "An order can't close until each item is ticked",
  ]),
  waiter: feature("waiter", "Waiters", Smartphone, "Every table on a phone", "The whole floor in a pocket", "Waiters send orders from the table and hear back when food is ready.", SCREENS.waiter, [
    "Runs in the phone's own browser",
    "Alerts when food is ready to serve",
    "Add another round to the same bill",
  ]),
  tables: feature("tables", "Tables", LayoutGrid, "Free, occupied or awaiting bill", "Know what every table needs next", "Free, in the kitchen, ready to serve or waiting for the bill.", SCREENS.tables, [
    "The open amount on each table",
    "See which foods are still cooking",
    "Settle, and the table is free again",
  ]),
  menu: feature("menu", "Menu", UtensilsCrossed, "Foods, prices and availability", "One menu, used everywhere", "The counter, the tables and the kitchen all work from a single list.", SCREENS.menu, [
    "Veg and non-veg marks",
    "Categories decide which cook gets each food",
    "Switch a food off when it runs out",
  ]),
  staff: feature("staff", "Staff", Users, "A login for every role", "Everyone gets their own login", "Choose a role, and they see only what their work needs.", SCREENS.staff, [
    "Manager, cashier, waiter, cook and packing roles",
    "Give each cook their food categories",
    "Switch a login off at any time",
  ]),
  expenses: feature("expenses", "Expenses", Wallet, "Spending against your sales", "Know what's left after spending", "Tag each expense and it is set against your sales for the same dates.", SCREENS.expenses, [
    "Your own tags, each with a color",
    "Who was paid, and how",
    "Spreadsheet export",
  ]),
  dashboard: feature("dashboard", "Sales dashboard", LayoutDashboard, "The whole day on one page", "The whole day on one page", "Sales, orders, average bill and spending, beside what the kitchen is doing now.", SCREENS.dashboard, [
    "Compared with the period before",
    "Live counts of what's queued, cooking and ready",
    "Any dates you choose, up to 92 days at a time",
  ]),
  reports: feature("reports", "Reports", BarChart3, "What sells, and when", "Find out what sells, and when", "Popular foods, busy hours, payment methods and cooking times.", SCREENS.reports, [
    "Sales trend by hour or by day",
    "Dine-in, takeaway and delivery side by side",
    "How each category performs",
  ]),
  printers: feature("printers", "Printers", Printer, "Bills and kitchen tickets", "The right paper at the right printer", "The counter prints the bill. Each kitchen prints only what it has to cook.", SCREENS.printers, [
    "USB, network and Bluetooth printers",
    "58 mm and 80 mm paper",
    "Direct printing from the desktop app, or the browser's print window",
  ]),
};
export type FeatureId = keyof typeof FEATURES;
export const FEATURE_LIST = Object.values(FEATURES) as (Feature & { id: FeatureId })[];
