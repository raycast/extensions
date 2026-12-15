import type { InvoiceObject } from "@/types/invoice";
import type { KsefDocument } from "@/types/ksef";

const KSEF_KINDS = ["vat", "correction", "vat_correction", "advance", "final", "margin"];

/** KSeF takes invoices only, so a proforma never goes there. */
export function isKsefKind({ kind }: { kind?: string | null }) {
  return !kind || KSEF_KINDS.includes(kind);
}

/** What the invoice itself says. A missing document does not prove it was never sent: ask `ApiKsef.status`. */
export function ksefDocumentOf(invoice: Pick<InvoiceObject, "ksef_data" | "ksef_number">): KsefDocument | null {
  const { ksef_data, ksef_number } = invoice;
  if (ksef_data?.status) return { ...ksef_data, ksef_number: ksef_data.ksef_number ?? ksef_number };
  return ksef_number ? { status: "success", ksef_number } : null;
}

/** An invoice in KSeF, or on its way there, can only be corrected. One that KSeF refused can be fixed and sent again. */
export function isInKsef(document: KsefDocument | null) {
  if (!document) return false;
  if (document.ksef_number) return true;
  return Boolean(document.status) && document.status !== "error" && document.status !== "rejected";
}

export function ksefLabel(document: KsefDocument) {
  if (document.ksef_number) return "In KSeF";
  return isInKsef(document) ? "Waiting for KSeF" : "Refused by KSeF";
}

export function ksefSummary(document: KsefDocument) {
  return [ksefLabel(document), document.ksef_number ?? document.status_description].filter(Boolean).join(": ");
}
