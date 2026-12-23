export interface TaskFormValues {
  summary: string;
  description: string;
  components: string[];
  sprint: string;
}

export function normalizeTaskFormValues(values: TaskFormValues): TaskFormValues {
  return {
    summary: toTrimmedString(values.summary),
    description: toTrimmedString(values.description),
    components: dedupeStrings(values.components),
    sprint: toTrimmedString(values.sprint),
  };
}

export function buildInitialTaskFormValues(): TaskFormValues {
  return {
    summary: "",
    description: "",
    components: [],
    sprint: "",
  };
}

export function sanitizeSelectedComponents(selectedValues: unknown[], allowedValues: unknown[]): string[] {
  const allowedSet = new Set(dedupeStrings(allowedValues));
  return dedupeStrings(selectedValues).filter((value) => allowedSet.has(value));
}

function dedupeStrings(values: unknown[]): string[] {
  return Array.from(new Set(values.map((value) => toTrimmedString(value)).filter(Boolean)));
}

function toTrimmedString(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number") {
    return String(value);
  }

  return "";
}
