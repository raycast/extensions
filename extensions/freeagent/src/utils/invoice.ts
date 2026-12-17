import { InvoiceCreateData, InvoiceFormValues } from "../types";
import { formatDateForAPI } from "./formatting";

/**
 * Parses payment terms (in days) from form/preference input.
 * Accepts non-negative whole numbers including "0" ("Due on Receipt").
 */
export function parsePaymentTerms(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;

  const days = Number(trimmed);
  if (!Number.isSafeInteger(days) || days < 0) return null;

  return days;
}

/**
 * Normalizes invoice form values into the payload expected by POST /v2/invoices.
 */
export function buildInvoicePayload(values: InvoiceFormValues): InvoiceCreateData {
  const contact = values.contact?.trim();
  if (!contact) {
    throw new Error("Please select a contact.");
  }

  const paymentTerms = parsePaymentTerms(values.payment_terms_in_days ?? "");
  if (paymentTerms === null) {
    throw new Error("Payment terms must be a non-negative whole number of days (e.g., 30 or 0).");
  }

  const reference = values.reference?.trim();

  return {
    contact,
    dated_on: values.dated_on ? formatDateForAPI(values.dated_on) : formatDateForAPI(new Date()),
    payment_terms_in_days: paymentTerms,
    send_new_invoice_emails: Boolean(values.send_new_invoice_emails),
    ...(reference ? { reference } : {}),
  };
}

function collectMessages(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap(collectMessages);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.message === "string" && record.message.trim()) {
      return [record.message.trim()];
    }
    if ("error" in record) {
      return collectMessages(record.error);
    }
  }
  return [];
}

/**
 * Extracts validation or API error messages from a FreeAgent JSON error body,
 * falling back to the HTTP status when the response has no structured details.
 */
export function parseFreeAgentErrorMessage(responseText: string, status: number): string {
  const fallback = `HTTP error! status: ${status}`;
  const trimmed = responseText.trim();
  if (!trimmed) return fallback;

  try {
    const data = JSON.parse(trimmed) as Record<string, unknown>;
    const messages = [
      ...collectMessages(data.errors),
      ...collectMessages(data.error_description),
      ...collectMessages(data.error),
      ...collectMessages(data.message),
    ];
    const unique = Array.from(new Set(messages));
    if (unique.length > 0) {
      return `${fallback} - ${unique.join("; ")}`;
    }
  } catch {
    // Non-JSON response body; fall back to HTTP status.
  }

  return fallback;
}
