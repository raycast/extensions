import { showInFinder, showToast, Toast } from "@raycast/api";
import { writeFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";
import { methodName } from "./format";
import { Payment } from "./mollie";

type Cell = string | number | null | undefined;

function csv(rows: Cell[][]) {
  const cell = (value: Cell) => {
    let text = value == null ? "" : String(value);
    // Text a spreadsheet would run as a formula, like a description starting with "=", gets a leading quote.
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return rows.map((row) => row.map(cell).join(",")).join("\n") + "\n";
}

export const paymentRows = (payments: Payment[]): Cell[][] => [
  [
    "Created",
    "Paid",
    "Payment ID",
    "Description",
    "Method",
    "Status",
    "Currency",
    "Amount",
    "Refunded",
    "Settled",
    "Customer ID",
  ],
  ...payments.map((p) => [
    p.createdAt,
    p.paidAt,
    p.id,
    p.description,
    methodName(p.method),
    p.status,
    p.amount.currency,
    p.amount.value,
    p.amountRefunded?.value,
    p.settlementAmount?.value,
    p.customerId,
  ]),
];

/** Writes CSV files to Downloads and reveals the first one. */
export async function saveCsv(files: { name: string; rows: Cell[][] }[]) {
  const paths = files.map((file) => join(homedir(), "Downloads", `${file.name.replace(/[^\w.-]+/g, "-")}.csv`));
  await Promise.all(files.map((file, i) => writeFile(paths[i], csv(file.rows))));
  await showToast(
    Toast.Style.Success,
    files.length > 1 ? `Saved ${files.length} files to Downloads` : "Saved to Downloads",
  );
  await showInFinder(paths[0]);
}
