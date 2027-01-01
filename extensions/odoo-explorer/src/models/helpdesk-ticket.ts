import { ModelConfig } from "../lib/types";

export const HELPDESK_TICKET_CONFIG: ModelConfig = {
  model: "helpdesk.ticket",
  title: "Helpdesk Tickets",
  description: "Tickets, teams, stages and SLA deadlines",
  icon: "🎫",
  titleField: "name",
  subtitleFields: ["partner_id", "team_id"],
  searchFields: ["name", "partner_id", "team_id", "user_id"],
  listFields: ["name", "partner_id", "team_id", "stage_id", "priority", "display_name"],
  orderBy: "create_date desc, id desc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "open", title: "Open", domain: [["stage_id.fold", "=", false]] },
    { key: "closed", title: "Closed", domain: [["stage_id.fold", "=", true]] },
  ],
  columns: [
    { field: "stage_id", label: "Stage" },
    { field: "priority", label: "Priority", format: "state" },
  ],
  companyField: "company_id",
  notInstalledHint: "Is the Helpdesk app installed and accessible to this user?",
  searchPlaceholder: "Search by ticket name, customer, team or assignee...",
};
