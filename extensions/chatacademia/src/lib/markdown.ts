// Renders the structured output of ChatAcademia tools as Markdown for Detail
// views. Pure, no Raycast imports.

const HIDDEN_KEYS = new Set(["creditsCharged", "retrievedAt"]);

export function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isPrimitive(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function primitiveText(value: string | number | boolean): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function renderObjectInline(value: Record<string, unknown>): string {
  const entries = Object.entries(value).filter(([key, item]) => item !== null && item !== "" && !HIDDEN_KEYS.has(key));
  const titleKey = ["question", "title", "name", "field", "gap", "requirement", "issue", "section", "step"].find(
    (key) => typeof value[key] === "string",
  );
  const head = titleKey ? `**${String(value[titleKey])}**` : "";
  const rest = entries
    .filter(([key]) => key !== titleKey)
    .map(([key, item]) => {
      if (isPrimitive(item)) return `  - ${humanize(key)}: ${primitiveText(item)}`;
      if (Array.isArray(item) && item.every(isPrimitive))
        return `  - ${humanize(key)}: ${item.map(primitiveText).join(", ")}`;
      return `  - ${humanize(key)}: ${JSON.stringify(item)}`;
    });
  return [head, ...rest].filter(Boolean).join("\n");
}

function renderValue(value: unknown, depth: number): string {
  if (value === null || value === undefined || value === "") return "_Not available_";
  if (isPrimitive(value)) return primitiveText(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return "_None_";
    return value
      .map((item, index) => {
        if (isPrimitive(item)) return `- ${primitiveText(item)}`;
        if (item && typeof item === "object")
          return `${index + 1}. ${renderObjectInline(item as Record<string, unknown>).replace(/^\n/, "")}`;
        return `- ${JSON.stringify(item)}`;
      })
      .join("\n");
  }
  if (typeof value === "object") {
    const heading = "#".repeat(Math.min(depth + 3, 6));
    return Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !HIDDEN_KEYS.has(key))
      .map(([key, item]) =>
        isPrimitive(item)
          ? `**${humanize(key)}:** ${primitiveText(item)}`
          : `${heading} ${humanize(key)}\n\n${renderValue(item, depth + 1)}`,
      )
      .join("\n\n");
  }
  return String(value);
}

// One section per top-level field; limitations go last.
export function renderToolOutput(title: string, output: Record<string, unknown>): string {
  const sections: string[] = [`# ${title}`];
  const keys = Object.keys(output).filter((key) => !HIDDEN_KEYS.has(key) && key !== "limitations");
  for (const key of keys) {
    const value = output[key];
    if (value === null || value === undefined) continue;
    sections.push(`## ${humanize(key)}\n\n${renderValue(value, 0)}`);
  }
  const limitations = output.limitations;
  if (Array.isArray(limitations) && limitations.length > 0) {
    sections.push(`---\n\n**Limitations**\n\n${limitations.map((item) => `- ${String(item)}`).join("\n")}`);
  }
  return sections.join("\n\n");
}

// Plain text version for copying/pasting.
export function toolOutputText(output: Record<string, unknown>): string {
  return renderToolOutput("", output)
    .replace(/^# \n\n/, "")
    .replace(/\*\*/g, "")
    .replace(/^#+ /gm, "")
    .trim();
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}
