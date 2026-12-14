export interface WorkspaceFormValues {
  name: string;
  description: string;
  color: string;
}

export const WORKSPACE_COLORS = [
  { title: "Indigo", value: "#6366f1" },
  { title: "Blue", value: "#2563eb" },
  { title: "Green", value: "#16a34a" },
  { title: "Orange", value: "#ea580c" },
  { title: "Red", value: "#dc2626" },
  { title: "Pink", value: "#db2777" },
  { title: "Gray", value: "#4b5563" },
];

export function validateWorkspace(values: WorkspaceFormValues): Partial<Record<keyof WorkspaceFormValues, string>> {
  const errors: Partial<Record<keyof WorkspaceFormValues, string>> = {};
  const name = values.name.trim();
  if (!name) errors.name = "Give the workspace a name";
  else if (name.length > 50) errors.name = "Use 50 characters or fewer";
  if (values.description.trim().length > 500) errors.description = "Use 500 characters or fewer";
  return errors;
}

export function buildCreateWorkspaceRequest(values: WorkspaceFormValues) {
  const description = values.description.trim();
  return { name: values.name.trim(), color: values.color, ...(description ? { description } : {}) };
}
