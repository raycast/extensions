import { Color, Image, List } from "@raycast/api";
import { Amount, Payment } from "./mollie";

const LOCALE = "nl-NL";

export function formatAmount(amount: Amount | number, currency = "EUR") {
  const [value, code] = typeof amount === "number" ? [amount, currency] : [Number(amount.value), amount.currency];
  return new Intl.NumberFormat(LOCALE, { style: "currency", currency: code }).format(value);
}

/** "€ 120,00 + £ 30,00", or a zero in the fallback currency. */
export function formatTotals(totals: Record<string, number>, fallback = "EUR") {
  const entries = Object.entries(totals).sort(([, a], [, b]) => b - a);
  return entries.length
    ? entries.map(([currency, value]) => formatAmount(value, currency)).join(" + ")
    : formatAmount(0, fallback);
}

/** Adds the year when it isn't this year, or when asked. */
export function formatDate(date: string | null | undefined, withYear = false) {
  if (!date) return "";
  const value = new Date(date);
  withYear ||= value.getFullYear() !== new Date().getFullYear();
  return value.toLocaleDateString(LOCALE, {
    day: "numeric",
    month: "short",
    year: withYear ? "numeric" : undefined,
  });
}

export function formatDateTime(date: string | null | undefined) {
  if (!date) return "";
  return new Date(date).toLocaleString(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Time for today, date otherwise. */
export function formatWhen(date: string) {
  const value = new Date(date);
  return value.toDateString() === new Date().toDateString()
    ? value.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })
    : formatDate(date);
}

// Method id → [icon file in assets/payment-methods, display name]
const METHODS: Record<string, [string, string]> = {
  creditcard: ["Credit-card", "Card"],
  americanexpress: ["Amex", "American Express"],
  cartebancaire: ["Carte-Bancaire", "Carte Bancaire"],
  maestro: ["Maestro", "Maestro"],
  mastercard: ["Mastercard", "Mastercard"],
  visa: ["Visa", "Visa"],
  postepay: ["PostePay", "PostePay"],
  applepay: ["Apple-Pay", "Apple Pay"],
  googlepay: ["Google-Pay", "Google Pay"],
  paypal: ["paypal", "PayPal"],
  ideal: ["iDEAL-Wero", "iDEAL"],
  idealin3: ["iDEALin3", "iDEAL in3"],
  idealqr: ["iDEAL-QR", "iDEAL QR"],
  klarna: ["klarna", "Klarna"],
  klarnapaylater: ["klarna", "Klarna"],
  klarnasliceit: ["klarna", "Klarna"],
  klarnapaynow: ["klarna", "Klarna"],
  alma: ["Alma", "Alma"],
  billie: ["Billie", "Billie"],
  in3: ["in3", "in3"],
  in3business: ["in3business", "in3 Business"],
  riverty: ["Riverty", "Riverty"],
  banktransfer: ["banktransfer", "Bank transfer"],
  directdebit: ["Direct-debit", "Direct debit"],
  bacs: ["BACS", "BACS"],
  bancontact: ["bancontact", "Bancontact"],
  belfius: ["belfius", "Belfius"],
  kbc: ["kbc", "KBC/CBC"],
  payconiq: ["Payconiq", "Payconiq"],
  eps: ["eps", "EPS"],
  giropay: ["giropay", "giropay"],
  bancomatpay: ["Bancomat", "Bancomat Pay"],
  mybank: ["mybank", "MyBank"],
  satispay: ["Satispay", "Satispay"],
  mbway: ["MB-Way", "MB WAY"],
  multibanco: ["Multibanco", "Multibanco"],
  blik: ["Blik", "BLIK"],
  przelewy24: ["P24", "Przelewy24"],
  bizum: ["Bizum", "Bizum"],
  mobilepay: ["MobilePay", "MobilePay"],
  swish: ["Swish", "Swish"],
  vipps: ["Vipps", "Vipps"],
  twint: ["Twint", "TWINT"],
  trustly: ["Trustly", "Trustly"],
  paybybank: ["Pay-By-Bank", "Pay by Bank"],
  wero: ["Wero", "Wero"],
  giftcard: ["giftcard", "Gift card"],
  voucher: ["voucher", "Voucher"],
  paysafecard: ["paysafecard", "paysafecard"],
  pointofsale: ["Point-of-Sale", "Point of sale"],
};

export function methodIcon(method: string | null | undefined): Image.ImageLike {
  return { source: `payment-methods/${METHODS[method ?? ""]?.[0] ?? "Fallback"}.png` };
}

export function methodName(method: string | null | undefined) {
  if (!method) return "Not chosen yet";
  return METHODS[method]?.[1] ?? method;
}

export const PAYMENT_STATUSES: { value: Payment["status"]; title: string; color: Color }[] = [
  { value: "paid", title: "Paid", color: Color.Green },
  { value: "authorized", title: "Authorized", color: Color.Yellow },
  { value: "open", title: "Open", color: Color.Blue },
  { value: "pending", title: "Pending", color: Color.Orange },
  { value: "failed", title: "Failed", color: Color.Red },
  { value: "expired", title: "Expired", color: Color.SecondaryText },
  { value: "canceled", title: "Canceled", color: Color.SecondaryText },
];

/** Status tag for the list: none for a plain paid payment, which is most of them. */
export function listTag(payment: Payment): List.Item.Accessory {
  const tag = paymentTag(payment);
  return payment.status === "paid" && (tag as { tag: { value: string } }).tag.value === "Paid" ? {} : tag;
}

/** Refund state wins over "paid": that's what you want to know about a paid payment. */
export function paymentTag(payment: Payment): List.Item.Accessory {
  const refunded = Number(payment.amountRefunded?.value ?? 0);
  if (refunded > 0) {
    const full = refunded >= Number(payment.amount.value);
    return { tag: { value: full ? "Refunded" : "Partly refunded", color: Color.Purple } };
  }
  if (Number(payment.amountChargedBack?.value ?? 0) > 0) return { tag: { value: "Charged back", color: Color.Red } };
  const status = PAYMENT_STATUSES.find((s) => s.value === payment.status);
  return { tag: { value: status?.title ?? payment.status, color: status?.color ?? Color.SecondaryText } };
}

/** Who paid: card holder, bank account holder, or nothing. */
export function payer(payment: Payment) {
  const d = payment.details;
  return d?.cardHolder || d?.consumerName || undefined;
}

/** Parses a positive amount typed in Dutch or English notation, with an optional currency sign or code. NaN for anything else, like "-25" or "10 or 20". */
export function parseAmount(input: string): number {
  const clean = input.trim().replace(/^([€$£]|[A-Za-z]{3})\s*|\s*([€$£]|[A-Za-z]{3})$/g, "");
  if (!/^\d[\d.,]*$/.test(clean)) return NaN;
  const normalized =
    /,\d{1,2}$/.test(clean) || /^\d{1,3}(\.\d{3})+$/.test(clean) // "10,95", "1.234,50", "1.234"
      ? clean.replace(/\./g, "").replace(",", ".")
      : clean.replace(/,/g, ""); // "10.95", "1,234.50"
  return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}
