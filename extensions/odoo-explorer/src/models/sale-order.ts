import { ModelConfig } from "../lib/types";

export const SALE_ORDER_CONFIG: ModelConfig = {
  model: "sale.order",
  title: "Sale Orders",
  description: "Quotations, confirmed orders and status",
  icon: "🧾",
  titleField: "name",
  subtitleFields: ["partner_id", "client_order_ref"],
  searchFields: ["name", "partner_id", "client_order_ref", "origin"],
  listFields: ["name", "partner_id", "client_order_ref", "state", "display_name"],
  orderBy: "date_order desc, id desc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "quotations", title: "Quotations", domain: [["state", "in", ["draft", "sent"]]] },
    { key: "confirmed", title: "Confirmed", domain: [["state", "=", "sale"]] },
    {
      key: "to-invoice",
      title: "To Invoice",
      domain: [
        ["state", "=", "sale"],
        ["invoice_status", "=", "to invoice"],
      ],
    },
    { key: "done", title: "Done", domain: [["state", "=", "done"]] },
    { key: "cancelled", title: "Cancelled", domain: [["state", "=", "cancel"]] },
  ],
  columns: [{ field: "state", label: "Status", format: "state" }],
  companyField: "company_id",
  notInstalledHint: "Is the Sales app installed and accessible to this user?",
  searchPlaceholder: "Search by order reference, customer or reference...",
};
