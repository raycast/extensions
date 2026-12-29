import { ModelConfig } from "../lib/types";

export const PRODUCT_CONFIG: ModelConfig = {
  model: "product.product",
  title: "Products",
  description: "Products, services and references",
  icon: "📦",
  titleField: "display_name",
  subtitleFields: [],
  searchFields: ["name", "default_code", "barcode"],
  relationSearchFields: ["product_template_attribute_value_ids.name"],
  listFields: ["name", "default_code", "type", "display_name"],
  orderBy: "name asc, id asc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "goods", title: "Goods", domain: [["type", "in", ["consu", "product"]]] },
    { key: "services", title: "Services", domain: [["type", "=", "service"]] },
  ],
  columns: [{ field: "type", label: "Type", format: "state" }],
  detailRelations: [
    {
      field: "product_template_attribute_value_ids",
      model: "product.template.attribute.value",
      fields: ["attribute_id", "name", "display_name"],
      labelField: "attribute_id",
      valueField: "name",
    },
  ],
  optionalFields: ["qty_available", "virtual_available", "product_template_attribute_value_ids"],
  companyField: "company_id",
  notInstalledHint: "Is the Inventory or Sales app installed and accessible to this user?",
  searchPlaceholder: "Search by product name, reference, barcode or attribute...",
};
