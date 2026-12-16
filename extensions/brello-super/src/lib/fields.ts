// Turns a tool's JSON Schema, as brello-mcp gives it, into form fields people can read.

import { SchemaProperty } from "./mcp";

export type FieldKind = "files" | "file" | "choice" | "longText" | "text" | "number" | "toggle";

export interface Field {
  key: string;
  kind: FieldKind;
  title: string;
  info?: string;
  placeholder?: string;
  required: boolean;
  options?: { value: string; title: string }[];
  defaultValue?: string | number | boolean;
  minimum?: number;
  maximum?: number;
}

/** Fields the extension fills itself. */
const MANAGED = new Set(["output_folder", "confirm"]);

/** "targetMB" and "crop_to_subject" as "Target MB" and "Crop to subject". */
export function humanize(key: string): string {
  const words = key
    .replace(/^setting_/, "")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=\.)\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** "Quality: small (Small), high (High)." gives the label and each option's title. */
function parseChoice(description: string, values: string[]) {
  const colon = description.indexOf(":");
  const label = colon > 0 ? description.slice(0, colon).trim() : undefined;
  const titles = new Map<string, string>();
  for (const value of values) {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = description.match(new RegExp(`(?:^|[\\s,:])${escaped} \\(([^)]+)\\)`));
    if (match) titles.set(value, match[1]);
  }
  const listEnd = description.search(/\)\.\s/);
  const rest = listEnd >= 0 ? description.slice(listEnd + 2).trim() : undefined;
  return { label, titles, rest: rest || undefined };
}

/** A hint for an empty number field: its range, its default, or an example. */
function numberHint(property: SchemaProperty): string {
  const { minimum, maximum } = property;
  if (minimum !== undefined && maximum !== undefined) return `${minimum} to ${maximum}`;
  if (minimum !== undefined) return `${minimum} or more`;
  if (maximum !== undefined) return `Up to ${maximum}`;
  if (typeof property.default === "number") return `For example, ${property.default}`;
  return "A number";
}

export function fieldsFor(properties: Record<string, SchemaProperty> = {}, required: string[] = []): Field[] {
  const fields: Field[] = [];
  for (const [key, property] of Object.entries(properties)) {
    if (MANAGED.has(key)) continue;
    const description = property.description ?? "";
    const parts = sentences(description);
    const isRequired = required.includes(key) || (key === "files" && (property.minItems ?? 0) > 0);
    const base = { key, required: isRequired, defaultValue: property.default };

    if (property.type === "array") {
      fields.push({ ...base, kind: "files", title: "Files", info: description || undefined });
    } else if (property.type === "boolean") {
      fields.push({
        ...base,
        kind: "toggle",
        title: humanize(key),
        placeholder: parts[0]?.replace(/\.$/, "") ?? humanize(key),
        info: parts.slice(1).join(" ") || undefined,
      });
    } else if (property.type === "number" || property.type === "integer") {
      fields.push({
        ...base,
        kind: "number",
        title: parts[0]?.replace(/\.$/, "") || humanize(key),
        info: parts.slice(1).join(" ") || undefined,
        placeholder: numberHint(property),
        minimum: property.minimum,
        maximum: property.maximum,
      });
    } else if (property.enum && property.enum.length > 0) {
      const { label, titles, rest } = parseChoice(description, property.enum);
      fields.push({
        ...base,
        kind: "choice",
        title: label || humanize(key),
        info: rest,
        options: property.enum.map((value) => ({ value, title: titles.get(value) ?? humanize(value) })),
      });
    } else if (/the path of a file/i.test(description) || /File$/.test(key)) {
      const colon = description.indexOf(":");
      fields.push({ ...base, kind: "file", title: colon > 0 ? description.slice(0, colon) : humanize(key) });
    } else {
      const example = description.match(/\(for example: ([^)]+)\)/);
      const colon = description.indexOf(":");
      const long = key === "text" || key === "setting_text" || /\btexts?\b|words/i.test(parts[0] ?? "");
      fields.push({
        ...base,
        kind: long ? "longText" : "text",
        title: example
          ? description.slice(0, example.index).trim()
          : colon > 0
            ? description.slice(0, colon)
            : humanize(key),
        placeholder: example?.[1] ?? (colon > 0 ? description.slice(0, colon) : humanize(key)),
        info: example ? undefined : description || undefined,
      });
    }
  }
  // The files first, as people pick them first.
  return fields.sort((a, b) => Number(b.kind === "files") - Number(a.kind === "files"));
}
