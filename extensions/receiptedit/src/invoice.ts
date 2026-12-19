// Form parsing for Create Invoice. No Raycast imports, so it can be tested on its own.

/** Trimmed text of an optional form field. */
export function text(value: string | undefined): string {
  return (value ?? "").trim();
}

export interface FormValues {
  documentType: string;
  layout: string;
  language: string;
  sellerName: string;
  sellerAddress?: string;
  sellerEmail?: string;
  buyerName?: string;
  buyerAddress?: string;
  number?: string;
  date?: Date | null;
  dueDate?: Date | null;
  items: string;
  taxRate?: string;
  currency: string;
  notes?: string;
  paymentDetails?: string;
}

export interface Item {
  description: string;
  quantity: number;
  unit_price: number;
}

export const DOCUMENT_TYPES = [
  { value: "invoice", title: "Invoice" },
  { value: "quote", title: "Quote" },
  { value: "estimate", title: "Estimate" },
  { value: "proforma", title: "Proforma Invoice" },
  { value: "credit_note", title: "Credit Note" },
  { value: "purchase_order", title: "Purchase Order" },
];

export const LANGUAGES = [
  { value: "en", title: "English" },
  { value: "es", title: "Spanish" },
  { value: "fr", title: "French" },
  { value: "de", title: "German" },
  { value: "pt", title: "Portuguese" },
  { value: "it", title: "Italian" },
  { value: "nl", title: "Dutch" },
  { value: "hi", title: "Hindi" },
  { value: "ar", title: "Arabic" },
  { value: "zh", title: "Chinese (Simplified)" },
  { value: "ja", title: "Japanese" },
];

export const CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "INR",
  "CHF",
  "JPY",
  "NZD",
  "SGD",
  "AED",
  "ZAR",
  "MXN",
  "BRL",
];

export function parseNumber(text: string): number {
  return Number(text.replace(/[\s$€£¥₹,]/g, ""));
}

/** One item per line: "Description | quantity | unit price", or "Description | price" for one unit. */
export function parseItems(text: string): Item[] {
  const items: Item[] = [];
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (const [index, line] of lines.entries()) {
    const parts = line.split("|").map((part) => part.trim());
    if (parts.length < 2 || parts.length > 3 || !parts[0]) {
      throw new Error(`Line ${index + 1}: write "Description | quantity | price" or "Description | price".`);
    }
    const quantity = parts.length === 3 ? parseNumber(parts[1]) : 1;
    const price = parseNumber(parts[parts.length - 1]);
    if (!Number.isFinite(quantity) || quantity < 0) throw new Error(`Line ${index + 1}: the quantity is not a number.`);
    if (!Number.isFinite(price)) throw new Error(`Line ${index + 1}: the price is not a number.`);
    items.push({ description: parts[0], quantity, unit_price: price });
  }
  if (items.length === 0) throw new Error("Add at least one item.");
  if (items.length > 100) throw new Error("Up to 100 items.");
  return items;
}

export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function buildBody(values: FormValues): Record<string, unknown> {
  const seller: Record<string, string> = { name: text(values.sellerName) };
  if (text(values.sellerAddress)) seller.address = text(values.sellerAddress);
  if (text(values.sellerEmail)) seller.email = text(values.sellerEmail);

  const body: Record<string, unknown> = {
    document_type: values.documentType,
    layout: values.layout,
    language: values.language,
    currency: values.currency,
    seller,
    items: parseItems(values.items),
  };
  if (text(values.buyerName) || text(values.buyerAddress)) {
    const buyer: Record<string, string> = {};
    if (text(values.buyerName)) buyer.name = text(values.buyerName);
    if (text(values.buyerAddress)) buyer.address = text(values.buyerAddress);
    body.buyer = buyer;
  }
  if (text(values.number)) body.number = text(values.number);
  if (values.date) body.date = isoDate(values.date);
  if (values.dueDate) {
    // Quotes, estimates and proforma invoices print "valid until"; the rest print a due or delivery date.
    const key = ["quote", "estimate", "proforma"].includes(values.documentType) ? "valid_until" : "due_date";
    body[key] = isoDate(values.dueDate);
  }
  if (text(values.taxRate)) body.tax_rate = parseNumber(text(values.taxRate));
  if (text(values.notes)) body.notes = text(values.notes);
  if (text(values.paymentDetails)) body.payment_details = text(values.paymentDetails);
  return body;
}
