import { type TaskOptions, apiRequest, fetchPdf, runInvoiceTask } from "@/api/request";
import type {
  CreateInvoicePayload,
  InvoiceObject,
  SendViaMailPayload,
  ShareLink,
  UpdateInvoicePayload,
} from "@/types/invoice";

type InvoiceRef = Pick<InvoiceObject, "uuid" | "kind">;

// The invoice list holds every kind of document, but most of them can only be changed in a
// collection of their own.
const COLLECTIONS: Record<string, string> = {
  correction: "corrective_invoices",
  vat_correction: "corrective_invoices",
  advance: "advance_invoices",
  final: "final_invoices",
  margin: "margin_invoices",
};

const collectionOf = ({ kind }: InvoiceRef) => COLLECTIONS[kind ?? ""] ?? "invoices";

export const ApiInvoice = {
  create(values: CreateInvoicePayload, options?: TaskOptions) {
    return runInvoiceTask("/async/invoices.json", values, options);
  },
  update(invoice: InvoiceRef, values: UpdateInvoicePayload) {
    return apiRequest(`/invoices/${invoice.uuid}.json`, { method: "PUT", body: values });
  },
  async setAsPaid(invoice: InvoiceRef, paidDate: string, options?: TaskOptions) {
    const collection = collectionOf(invoice);
    const path = `/${collection}/${invoice.uuid}/paid.json`;
    const body = { paid_date: paidDate };

    // Only plain invoices are marked as paid through a task, the other kinds change at once.
    if (collection === "invoices") {
      await runInvoiceTask(`/async${path}`, body, options);
    } else {
      await apiRequest(path, { method: "POST", body });
    }
  },
  sendMail(invoice: InvoiceRef, options: SendViaMailPayload) {
    // Advance and final invoices are sent from the shared collection.
    const collection = invoice.kind === "advance" || invoice.kind === "final" ? "invoices" : collectionOf(invoice);
    return apiRequest(`/${collection}/${invoice.uuid}/deliver_via_email.json`, { method: "POST", body: options });
  },
  /** Marks the invoice as printed in inFakt. */
  downloadPdf(invoice: InvoiceRef) {
    return fetchPdf(`/${collectionOf(invoice)}/${invoice.uuid}/pdf.json?document_type=original&locale=pl`);
  },
  /** The public page of an invoice, created or prolonged when there is no active one. `today` is yyyy-MM-dd. */
  async shareLink({ uuid }: Pick<InvoiceObject, "uuid">, today: string): Promise<ShareLink> {
    const path = `/invoices/${uuid}/share_links`;
    const isActive = (link: Partial<ShareLink>) => !link.expiration_date || link.expiration_date >= today;

    // inFakt answers with an empty object when the invoice has no link.
    let link = await apiRequest<Partial<ShareLink>>(`${path}.json`);
    if (!link.share_link) {
      link = await apiRequest(`${path}.json`, { method: "POST" });
    } else if (!isActive(link)) {
      link = await apiRequest(`${path}/prolong.json`, { method: "POST" });
    }

    const { share_link, expiration_date } = link;
    if (!share_link) throw new Error("inFakt did not return the link");
    return { share_link, expiration_date };
  },
  delete(invoice: InvoiceRef) {
    return apiRequest(`/${collectionOf(invoice)}/${invoice.uuid}.json`, { method: "DELETE" });
  },
};
