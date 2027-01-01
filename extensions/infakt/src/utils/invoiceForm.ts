import { addDays, differenceInCalendarDays, format, isValid, parseISO } from "date-fns";

import type { BankAccountObject } from "@/types/bank_account";
import type { ClientObject } from "@/types/client";
import type { InvoiceFormValues, InvoiceObject, InvoicePayload, InvoiceServicePayload, Service } from "@/types/invoice";
import type { ProductObject } from "@/types/product";
import { type InvoiceLine, productKey, serviceKey } from "@/utils/invoiceLines";

const DEFAULT_CURRENCY = "PLN";

// Details the form does not show, repeated on a similar invoice. The period of a continuous service
// is left out, because it belongs to the original.
const REPEATED_FIELDS = [
  "split_payment",
  "split_payment_type",
  "invoice_date_kind",
  "transaction_kind_id",
  "document_markings_ids",
  "seller_signature",
] as const;

type Details = Partial<InvoiceObject>;

const toApiDate = (date: Date) => format(date, "yyyy-MM-dd");

function readDate(value: unknown): Date | null {
  const date = value instanceof Date ? value : typeof value === "string" ? parseISO(value) : null;
  return date && isValid(date) ? date : null;
}

/** Days from issuing an invoice to its due date. */
export function paymentTermOf({ invoice_date, payment_date }: Details) {
  const issued = readDate(invoice_date);
  const due = readDate(payment_date);
  if (!issued || !due) return null;

  const days = differenceInCalendarDays(due, issued);
  return days >= 0 ? days : null;
}

/** inFakt keeps the client's payment term as text. */
export function readPaymentTerm(days?: string | null) {
  return /^\d+$/.test(days ?? "") ? Number(days) : null;
}

export function dueDate(invoiceDate: Date | null, term: number | null) {
  return invoiceDate && term !== null ? addDays(invoiceDate, term) : null;
}

type InitialValuesOptions = {
  today: Date;
  /** The invoice to edit. */
  invoice?: Details;
  /** The invoice to issue a similar one from. */
  template?: Details;
  /** The client to issue a new invoice for. */
  client?: Partial<ClientObject>;
  draft?: Record<string, unknown>;
};

export function initialFormValues({
  today,
  invoice,
  template,
  client,
  draft,
}: InitialValuesOptions): InvoiceFormValues {
  const source = invoice ?? template;
  const clientId = source ? source.client_id : client?.id;
  const term = template ? paymentTermOf(template) : readPaymentTerm(client?.days_to_payment);

  const values: InvoiceFormValues = {
    kind: source?.kind ?? "vat",
    client_id: clientId ? String(clientId) : "",
    invoice_date: invoice ? readDate(invoice.invoice_date) : today,
    sale_date: invoice ? readDate(invoice.sale_date) : today,
    payment_date: invoice ? readDate(invoice.payment_date) : dueDate(today, term),
    currency: source?.currency || DEFAULT_CURRENCY,
    vat_exchange_date_kind: source?.vat_exchange_date_kind ?? "",
    sale_type: source?.sale_type ?? "",
    payment_method: source?.payment_method || client?.payment_method || "transfer",
    bank_account: source?.bank_account ?? "",
    vat_exemption_reason: source?.vat_exemption_reason ? String(source.vat_exemption_reason) : "",
    notes: (source ? source.notes : client?.invoice_note) ?? "",
  };
  if (!draft) return values;

  const restored = Object.entries(values).map(([field, value]) => {
    if (!(field in draft)) return [field, value];
    return [field, field.endsWith("_date") ? readDate(draft[field]) : String(draft[field] ?? "")];
  });
  return Object.fromEntries(restored);
}

type RulesOptions = {
  values: Pick<InvoiceFormValues, "currency" | "client_id">;
  lines: InvoiceLine[];
  clients?: Pick<ClientObject, "id" | "country">[];
  products?: Pick<ProductObject, "id" | "tax_symbol">[];
  services?: Pick<Service, "id" | "tax_symbol">[];
  /** The invoice being edited. */
  invoice?: Details;
  template?: Details;
};

/** Which of the conditional fields the invoice needs. inFakt refuses an invoice without them. */
export function invoiceRules({ values, lines, clients, products, services, invoice, template }: RulesOptions) {
  const source = invoice ?? template;
  const client = clients?.find(({ id }) => String(id) === values.client_id);
  const isSourceClient = String(source?.client_id) === values.client_id;
  const country = client ? client.country : isSourceClient ? source?.client_country : null;

  const taxSymbols = new Map<string, string | null | undefined>([
    ...(products ?? []).map((product) => [productKey(product), product.tax_symbol] as const),
    ...(services ?? []).map((service) => [serviceKey(service), service.tax_symbol] as const),
  ]);

  return {
    hasForeignCurrency: values.currency !== DEFAULT_CURRENCY,
    hasForeignClient: Boolean(country) && country !== "PL",
    hasExemptLine: lines.some(({ source }) => taxSymbols.get(source) === "zw"),
    // An invoice for a continuous service has a period instead.
    hasSaleDate: !invoice?.continuous_service_start_on,
  };
}

export type InvoiceRules = ReturnType<typeof invoiceRules>;

type BuildInvoiceOptions = {
  rules: InvoiceRules;
  /** The invoice being edited. */
  invoice?: Details;
  template?: Details;
};

function repeatedDetails(template: Details): Partial<InvoicePayload> {
  const details = REPEATED_FIELDS.map((field) => [field, template[field]] as const).filter(([field, value]) => {
    if (field === "invoice_date_kind" && String(value).startsWith("continuous")) return false;
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  });
  return Object.fromEntries(details);
}

/** Turns the form into what inFakt expects. A field left out gets inFakt's default. */
export function buildInvoice(
  values: InvoiceFormValues,
  services: InvoiceServicePayload[],
  { rules, invoice, template }: BuildInvoiceOptions,
): InvoicePayload {
  const { invoice_date, sale_date, payment_date } = values;

  return {
    ...(template && repeatedDetails(template)),
    ...(!invoice && { kind: values.kind }),
    client_id: values.client_id,
    ...(invoice_date && { invoice_date: toApiDate(invoice_date) }),
    ...(rules.hasSaleDate && sale_date && { sale_date: toApiDate(sale_date) }),
    ...(payment_date && { payment_date: toApiDate(payment_date) }),
    currency: values.currency,
    ...(rules.hasForeignCurrency && { vat_exchange_date_kind: values.vat_exchange_date_kind }),
    ...(rules.hasForeignClient && { sale_type: values.sale_type }),
    payment_method: values.payment_method,
    bank_account: values.bank_account,
    // An update has to send empty fields too, or the old values would stay.
    ...(rules.hasExemptLine &&
      (values.vat_exemption_reason || invoice?.vat_exemption_reason) && {
        vat_exemption_reason: Number(values.vat_exemption_reason) || null,
      }),
    ...((values.notes || invoice) && { notes: values.notes }),
    services,
  };
}

type Account = Pick<BankAccountObject, "account_number" | "default"> & { currency: string | null };

const accountCurrency = ({ currency }: Account) => currency || DEFAULT_CURRENCY;

/** The account to suggest: one in the invoice's currency if there is any, the default one first. */
export function pickBankAccount(accounts: Account[], currency: string) {
  const matching = accounts.filter((account) => accountCurrency(account) === currency);
  const candidates = matching.length > 0 ? matching : accounts;
  return (candidates.find((account) => account.default) ?? candidates[0])?.account_number ?? "";
}
