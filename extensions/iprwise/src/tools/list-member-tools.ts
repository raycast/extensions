import { TOOLS } from "../lib/client";
import { type Field, fieldHint } from "../lib/core";

/** What a field takes, in the terms of the JSON object for run-member-tool. */
function takes(field: Field): string {
  if (field.enum) return `one of ${field.enum.join(", ")}`;
  if (field.type === "array") return `list of ${field.items ? takes(field.items) : "text"}`;
  if (field.type === "object") return `{${Object.keys(field.properties ?? {}).join(", ")}}`;
  if (field.type === "boolean") return "true or false";
  return fieldHint("", field) || "text";
}

/**
 * Lists the 28 IPRwise tools that need the user's API key, with their fields: patent records of the EPO and the USPTO,
 * US trademark status, Madrid refusals and renewals, goods and services wording, IP office news and more. Call it to
 * find the name and the fields for run-member-tool.
 */
export default function tool() {
  return TOOLS.filter(({ open }) => !open)
    .map(({ name, summary, inputSchema: { properties = {}, required = [] } }) =>
      [
        `${name}: ${summary}`,
        ...Object.entries(properties).map(
          ([id, field]) =>
            `  ${id} (${required.includes(id) ? "required, " : ""}${takes(field)}): ${field.description ?? ""}`,
        ),
      ].join("\n"),
    )
    .join("\n\n");
}
