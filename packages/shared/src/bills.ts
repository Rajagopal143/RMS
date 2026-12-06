/** Naming a table's bills. Kept free of imports so the API can use it too. */

export const MAX_BILL_LABEL = 20;

/** "Bill B", or the name someone gave it. A table's only bill is just "Bill". */
export const billName = (o: { billLabel: string | null }) =>
  !o.billLabel ? "Bill" : /^[A-Z]$/.test(o.billLabel) ? `Bill ${o.billLabel}` : o.billLabel;

/** Where food goes, short: "T3", or "T3 · B" when the table has several bills. */
export const tableMark = (tableNo: string | null | undefined, billLabel?: string | null) =>
  billLabel ? `${tableNo} · ${billLabel}` : (tableNo ?? "");
