import { ModelConfig } from "../lib/types";

export const PRODUCT_CONFIG: ModelConfig = {
  model: "product.product",
  title: "Products",
  description: "Products, services and references",
  icon: "📦",
  titleField: "name",
  subtitleFields: ["default_code"],
  searchFields: ["name", "default_code", "barcode"],
  listFields: ["name", "default_code", "type", "display_name"],
  orderBy: "name asc, id asc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "goods", title: "Goods", domain: [["type", "in", ["consu", "product"]]] },
    { key: "services", title: "Services", domain: [["type", "=", "service"]] },
  ],
  columns: [{ field: "type", label: "Type", format: "state" }],
  optionalFields: ["qty_available", "virtual_available"],
  companyField: "company_id",
  notInstalledHint: "Is the Inventory or Sales app installed and accessible to this user?",
  searchPlaceholder: "Search by product name, internal reference or barcode...",
};
