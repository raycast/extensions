import { ModelConfig } from "../lib/types";

export const INVOICE_CONFIG: ModelConfig = {
  model: "account.move",
  title: "Invoices",
  description: "Customer invoices, credit notes and vendor bills",
  icon: "📄",
  titleField: "name",
  subtitleFields: ["partner_id"],
  searchFields: ["name", "partner_id", "ref", "payment_reference"],
  listFields: ["name", "partner_id", "state", "display_name"],
  orderBy: "date desc, id desc",
  filters: [
    {
      key: "all",
      title: "All",
      domain: [["move_type", "in", ["out_invoice", "out_refund", "in_invoice", "in_refund"]]],
    },
    { key: "customer-invoices", title: "Customer Invoices", domain: [["move_type", "=", "out_invoice"]] },
    { key: "customer-credit-notes", title: "Customer Credit Notes", domain: [["move_type", "=", "out_refund"]] },
    { key: "vendor-bills", title: "Vendor Bills", domain: [["move_type", "=", "in_invoice"]] },
    { key: "vendor-refunds", title: "Vendor Refunds", domain: [["move_type", "=", "in_refund"]] },
  ],
  columns: [{ field: "state", label: "Status", format: "state" }],
  companyField: "company_id",
  notInstalledHint: "Is the Invoicing app installed and accessible to this user?",
  searchPlaceholder: "Search by invoice number, customer or reference...",
};
