import { ModelConfig } from "../lib/types";

export const CONTACT_CONFIG: ModelConfig = {
  model: "res.partner",
  title: "Contacts",
  description: "Contacts, companies, customers and vendors",
  icon: "👤",
  titleField: "name",
  subtitleFields: ["email", "phone"],
  searchFields: ["name", "email", "phone", "vat", "ref", "parent_id", "country_id"],
  listFields: ["name", "email", "phone", "city", "parent_id", "display_name"],
  orderBy: "name asc, id asc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "companies", title: "Companies", domain: [["is_company", "=", true]] },
    { key: "contacts", title: "Contacts", domain: [["is_company", "=", false]] },
    { key: "customers", title: "Customers", domain: [["customer_rank", ">", 0]] },
    { key: "vendors", title: "Vendors", domain: [["supplier_rank", ">", 0]] },
  ],
  columns: [
    { field: "city", label: "City" },
    { field: "parent_id", label: "Related Company" },
  ],
  detailFields: ["name", "email", "phone", "parent_id", "country_id", "city", "vat", "ref"],
  searchPlaceholder: "Search by name, email, phone, VAT, company or country...",
};
