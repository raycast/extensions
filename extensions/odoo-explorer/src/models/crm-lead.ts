import { ModelConfig } from "../lib/types";

export const CRM_LEAD_CONFIG: ModelConfig = {
  model: "crm.lead",
  title: "CRM Leads",
  description: "Leads, opportunities and stages",
  icon: "📈",
  titleField: "name",
  subtitleFields: ["partner_id", "email_from"],
  searchFields: ["name", "partner_id", "email_from", "contact_name"],
  listFields: ["name", "partner_id", "email_from", "stage_id", "display_name"],
  orderBy: "create_date desc, id desc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "leads", title: "Leads", domain: [["type", "=", "lead"]] },
    { key: "opportunities", title: "Opportunities", domain: [["type", "=", "opportunity"]] },
    { key: "won", title: "Won", domain: [["stage_id.is_won", "=", true]] },
    { key: "lost", title: "Lost", domain: [["active", "=", false]] },
  ],
  columns: [{ field: "stage_id", label: "Stage" }],
  companyField: "company_id",
  notInstalledHint: "Is the CRM app installed and accessible to this user?",
  searchPlaceholder: "Search by lead name, customer, email or contact...",
};
