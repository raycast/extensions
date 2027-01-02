export interface InvoiceFields {
  invoiceNumber?: string;
  invoiceDate?: string;
  dueDate?: string;
  vendor?: string;
  subtotal?: string;
  tax?: string;
  total?: string;
}

const MONEY = String.raw`(?:[$€£]\s*)?[\d,]+\.\d{2}`;
const DATE = String.raw`(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})`;

function firstMatch(text: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim().replace(/\s+/g, " ");
  }
  return undefined;
}

export function extractInvoiceFields(text: string): InvoiceFields {
  const fields: InvoiceFields = {};
  fields.invoiceNumber = firstMatch(text, [
    new RegExp(String.raw`invoice\s*(?:no\.?|number|#)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9\-_/]*)`, "i"),
    /\b(INV[-_ ]?\d[\w-]*)\b/i,
  ]);
  fields.invoiceDate = firstMatch(text, [
    new RegExp(String.raw`invoice\s*date\s*[:\-]?\s*(${DATE})`, "i"),
    new RegExp(String.raw`(?<!due\s)date\s*[:\-]\s*(${DATE})`, "i"),
  ]);
  fields.dueDate = firstMatch(text, [new RegExp(String.raw`due\s*date\s*[:\-]?\s*(${DATE})`, "i")]);
  fields.subtotal = firstMatch(text, [new RegExp(String.raw`sub\s*-?\s*total\s*[:\-]?\s*(${MONEY})`, "i")]);
  fields.tax = firstMatch(text, [new RegExp(String.raw`(?:sales\s*)?tax(?:\s*\([^)]*\))?\s*[:\-]?\s*(${MONEY})`, "i")]);
  fields.total = firstMatch(text, [
    new RegExp(String.raw`(?:grand\s*total|amount\s*due|balance\s*due|total\s*due)\s*[:\-]?\s*(${MONEY})`, "i"),
    new RegExp(String.raw`(?<!sub\s*-?\s*)total\s*[:\-]?\s*(${MONEY})`, "i"),
  ]);
  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 1 && !/^invoice\b/i.test(line));
  if (firstLine && firstLine.length <= 80) fields.vendor = firstLine;
  return fields;
}

export function formatInvoiceFields(fields: InvoiceFields): string {
  const rows: Array<[string, string | undefined]> = [
    ["Vendor", fields.vendor],
    ["Invoice Number", fields.invoiceNumber],
    ["Invoice Date", fields.invoiceDate],
    ["Due Date", fields.dueDate],
    ["Subtotal", fields.subtotal],
    ["Tax", fields.tax],
    ["Total", fields.total],
  ];
  return rows
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}\t${value}`)
    .join("\n");
}
