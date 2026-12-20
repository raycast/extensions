import { ModelConfig } from "../lib/types";

export const PROJECT_TASK_CONFIG: ModelConfig = {
  model: "project.task",
  title: "Project Tasks",
  description: "Tasks, projects, stages and deadlines",
  icon: "✅",
  titleField: "name",
  subtitleFields: ["project_id"],
  searchFields: ["name", "project_id", "partner_id"],
  listFields: ["name", "project_id", "stage_id", "date_deadline", "display_name"],
  orderBy: "date_deadline asc, id desc",
  filters: [
    { key: "all", title: "All", domain: [] },
    { key: "open", title: "Open", domain: [["state", "not in", ["1_done", "1_canceled"]]] },
    { key: "in-progress", title: "In Progress", domain: [["state", "=", "01_in_progress"]] },
    { key: "done", title: "Done", domain: [["state", "=", "1_done"]] },
    { key: "cancelled", title: "Cancelled", domain: [["state", "=", "1_canceled"]] },
  ],
  columns: [
    { field: "stage_id", label: "Stage" },
    { field: "date_deadline", label: "Deadline", format: "date" },
  ],
  companyField: "company_id",
  notInstalledHint: "Is the Project app installed and accessible to this user?",
  searchPlaceholder: "Search by task name, project or customer...",
};
