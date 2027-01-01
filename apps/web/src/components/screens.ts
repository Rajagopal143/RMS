import billing from "../assets/screens/billing.webp";
import dashboard from "../assets/screens/dashboard.webp";
import expenses from "../assets/screens/expenses.webp";
import kitchen from "../assets/screens/kitchen.webp";
import menu from "../assets/screens/menu.webp";
import orders from "../assets/screens/orders.webp";
import packing from "../assets/screens/packing.webp";
import printers from "../assets/screens/printers.webp";
import reports from "../assets/screens/reports.webp";
import staff from "../assets/screens/staff.webp";
import tables from "../assets/screens/tables.webp";
import waiter from "../assets/screens/waiter.webp";

export interface Screen {
  src: string;
  size: [number, number];
  alt: string;
}
const screen = (src: string, width: number, height: number, alt: string): Screen => ({ src, size: [width, height], alt });

/** Captured from the running apps with the demo restaurant, cropped to the working area. */
export const SCREENS = {
  billing: screen(billing, 1339, 964, "FOODY billing screen: the menu on the left, a takeaway order with its total and payment choice on the right"),
  dashboard: screen(dashboard, 1495, 1061, "FOODY dashboard: total sales, orders, average bill, expenses, and what is queued and cooking right now"),
  expenses: screen(expenses, 1339, 964, "FOODY expenses screen: sales, expenses and profit, with spending grouped by tag"),
  kitchen: screen(kitchen, 1664, 806, "FOODY kitchen screen: order tickets with waiting times, and Start and Done buttons"),
  menu: screen(menu, 1339, 964, "FOODY menu screen: foods with categories, prices and an available switch"),
  orders: screen(orders, 1339, 964, "FOODY orders screen: open orders grouped into in queue, cooking and ready"),
  packing: screen(packing, 1664, 910, "FOODY packing screen: takeaway and delivery orders to tick off item by item"),
  printers: screen(printers, 1339, 500, "FOODY printers screen: a counter printer for bills and a printer for each kitchen"),
  reports: screen(reports, 1495, 1061, "FOODY reports: sales trend, order types, payment methods, popular foods and category performance"),
  staff: screen(staff, 1339, 678, "FOODY staff screen: each person's login, role and food categories"),
  tables: screen(tables, 1339, 964, "FOODY tables screen: every table's state, with one table's bill open"),
  waiter: screen(waiter, 702, 1440, "FOODY on a waiter's phone: which tables are free, in the kitchen or ready to serve"),
};
