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

const NUMBER_HELP = "Write it like 1250.50, 1250,50, 1,250.50 or 1.250,50.";

function count(value: string, char: string): number {
  return value.split(char).length - 1;
}

/**
 * Reads a number typed with a decimal point or a decimal comma.
 * "12.50", "12,50", "1,250.50", "1.250,50", "1,250" and "1 250,50" all work.
 * A single comma followed by 1 or 2 digits (or after a lone 0) is a decimal comma; followed by 3 digits it groups thousands.
 * A single point is always a decimal point. Returns NaN for empty or unclear input such as "1,2345" or "1.250.5".
 */
export function parseNumber(input: string): number {
  let value = input.replace(/[\s'\u2019$€£¥₹]/g, "");
  let sign = 1;
  if (value.startsWith("-")) {
    sign = -1;
    value = value.slice(1);
  }
  if (!/^[\d.,]+$/.test(value) || !/\d/.test(value)) return NaN;

  const lastComma = value.lastIndexOf(",");
  const lastDot = value.lastIndexOf(".");
  let decimal: "," | "." | undefined;
  let group: "," | "." | undefined;
  if (lastComma >= 0 && lastDot >= 0) {
    decimal = lastComma > lastDot ? "," : ".";
    group = decimal === "," ? "." : ",";
  } else if (lastComma >= 0) {
    const digitsAfter = value.length - lastComma - 1;
    const leadingZero = /^0?,/.test(value);
    if (count(value, ",") === 1 && (digitsAfter === 1 || digitsAfter === 2 || leadingZero)) decimal = ",";
    else group = ",";
  } else if (lastDot >= 0) {
    if (count(value, ".") === 1) decimal = ".";
    else group = ".";
  }

  let whole = value;
  let fraction = "";
  if (decimal) {
    const at = value.lastIndexOf(decimal);
    whole = value.slice(0, at);
    fraction = value.slice(at + 1);
    if (!/^\d+$/.test(fraction)) return NaN;
  }
  if (group) {
    const groups = new RegExp(`^\\d{1,3}(\\${group}\\d{3})+$`);
    if (!groups.test(whole)) return NaN;
    whole = whole.split(group).join("");
  } else if (!/^\d*$/.test(whole)) {
    return NaN;
  }
  return sign * Number(`${whole || "0"}.${fraction || "0"}`);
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
    const quantityText = parts.length === 3 ? parts[1] : "1";
    const priceText = parts[parts.length - 1];
    if (!quantityText) throw new Error(`Line ${index + 1}: add a quantity.`);
    if (!priceText) throw new Error(`Line ${index + 1}: add a price.`);
    const quantity = parseNumber(quantityText);
    const price = parseNumber(priceText);
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw new Error(`Line ${index + 1}: the quantity "${quantityText}" is not a clear number. ${NUMBER_HELP}`);
    }
    if (!Number.isFinite(price)) {
      throw new Error(`Line ${index + 1}: the price "${priceText}" is not a clear number. ${NUMBER_HELP}`);
    }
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
