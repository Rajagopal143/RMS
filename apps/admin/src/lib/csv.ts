type Cell = string | number | null | undefined;

/**
 * Text that starts like a formula gets a leading apostrophe, so a customer or vendor name
 * can't run as one when the file is opened in a spreadsheet.
 */
function escapeCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const toCsv = (rows: Cell[][]) => rows.map((r) => r.map(escapeCell).join(",")).join("\r\n");

/** Saves rows as a CSV file. The BOM makes Excel read ₹ and other non-ASCII text correctly. */
export function downloadCsv(filename: string, rows: Cell[][]) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
