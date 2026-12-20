import { ModelConfig } from "../lib/types";

export const PURCHASE_ORDER_CONFIG: ModelConfig = {
  model: "purchase.order",
  title: "Purchase Orders",
  description: "RFQs, purchase orders and vendors",
  icon: "🛒",
  titleField: "name",
  subtitleFields: ["partner_id", "origin"],
  searchFields: ["name", "partner_id", "origin", "partner_ref"],
  listFields: ["name", "partner_id", "origin", "state", "display_name"],
  orderBy: "date_order desc, id desc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "rfqs", title: "RFQs", domain: [["state", "in", ["draft", "sent"]]] },
    { key: "to-approve", title: "To Approve", domain: [["state", "=", "to approve"]] },
    { key: "purchase-orders", title: "Purchase Orders", domain: [["state", "=", "purchase"]] },
    { key: "done", title: "Done", domain: [["state", "=", "done"]] },
    { key: "cancelled", title: "Cancelled", domain: [["state", "=", "cancel"]] },
  ],
  columns: [{ field: "state", label: "Status", format: "state" }],
  companyField: "company_id",
  notInstalledHint: "Is the Purchase app installed and accessible to this user?",
  searchPlaceholder: "Search by purchase order reference, vendor or origin...",
};
