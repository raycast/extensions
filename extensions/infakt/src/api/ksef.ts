import { PendingTaskError, ResponseError, apiRequest } from "@/api/request";
import type { InvoiceObject } from "@/types/invoice";
import type { KsefDocument } from "@/types/ksef";

type InvoiceRef = Pick<InvoiceObject, "uuid">;

// One route serves every kind of invoice. The older ones under /ksef are switched off.
const documentPath = ({ uuid }: InvoiceRef) => `/ksef2/documents/${uuid}`;

export const ApiKsef = {
  /** Resolves to null for an invoice that was never sent. Rejects when that could not be checked. */
  async status(invoice: InvoiceRef): Promise<KsefDocument | null> {
    try {
      const document = await apiRequest<KsefDocument>(`${documentPath(invoice)}/status.json`);
      return document.status ? document : null;
    } catch (error) {
      // A 422 may also mean that the KSeF integration has lapsed. Invoices that already have a KSeF
      // number are recognised by the number itself, see `ksefDocumentOf`.
      if (error instanceof ResponseError && (error.status === 404 || error.status === 422)) return null;
      throw error;
    }
  },
  /** Queues the invoice for KSeF, which cannot be undone. The KSeF number comes later, with `status`. */
  async send(invoice: InvoiceRef): Promise<KsefDocument> {
    let document: KsefDocument;
    try {
      document = await apiRequest<KsefDocument>(`${documentPath(invoice)}/send.json`, { method: "POST" });
    } catch (error) {
      if (error instanceof ResponseError && error.status < 500) throw error;
      // Without a clear answer the invoice may be in KSeF already, so this is not a failure to repeat.
      throw new PendingTaskError("The invoice may already be on its way. Check its KSeF status before trying again");
    }

    if (document.status === "rejected" || document.status === "error") {
      throw new Error(document.status_description || "inFakt cannot send this invoice to KSeF");
    }
    return document;
  },
};
