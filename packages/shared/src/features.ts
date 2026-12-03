/**
 * The features the platform owner can switch on and off per restaurant, each with an optional
 * limit on how many database rows it may hold. Kept free of imports so the API can use it too.
 */
export type FeatureKey = "billing" | "tables" | "menu" | "expenses" | "payroll" | "staff" | "printers" | "reports" | "assistant";

export interface FeatureInfo {
  key: FeatureKey;
  label: string;
  description: string;
  /** What "delete all data" removes, shown before the platform owner confirms. */
  resetNote: string;
}

export const FEATURES: FeatureInfo[] = [
  { key: "billing", label: "Billing & orders", description: "Billing, table orders, kitchen and packing", resetNote: "Deletes every order and bill. Sales reports go back to zero." },
  { key: "tables", label: "Tables", description: "Dining tables", resetNote: "Deletes every dining table. Past bills keep their table names." },
  { key: "menu", label: "Menu", description: "Foods and categories", resetNote: "Deletes every food and category, and clears cooks' and printers' categories." },
  { key: "expenses", label: "Expenses", description: "Expense tracker", resetNote: "Deletes every expense and expense tag, including salary expenses." },
  { key: "payroll", label: "Attendance & salaries", description: "Attendance, salaries and payments", resetNote: "Deletes all attendance and salary payment records. Expense entries stay." },
  { key: "staff", label: "Staff logins", description: "Creating and editing staff", resetNote: "Deletes every staff login except the owner's, with their attendance and salary records." },
  { key: "printers", label: "Printers", description: "Bill and kitchen printers", resetNote: "Deletes every printer set up." },
  { key: "reports", label: "Sales reports", description: "Daily and monthly reports", resetNote: "Reports hold no data of their own." },
  { key: "assistant", label: "Voice assistant", description: "Talk to the app with Gemini", resetNote: "Deletes the record of voice actions." },
];

export const featureInfo = (key: FeatureKey) => FEATURES.find((f) => f.key === key)!;

export interface FeatureState {
  key: FeatureKey;
  enabled: boolean;
  /** Most rows allowed; null for no limit. */
  rowLimit: number | null;
  rows: number;
  tables: { name: string; rows: number }[];
  lastResetAt: string | null;
  lastResetRows: number | null;
}
