import { parse } from "smol-toml";
import schema from "./settings-schema.json";
export const settings = schema;
export type Setting = (typeof schema)[number];
export function validateValue(field: Setting, raw: string) {
  const value = parse(`value = ${raw}`).value;
  const type = field.type.toLowerCase();
  if (
    (type.includes("boolean") || type === "bool") &&
    typeof value !== "boolean"
  )
    throw new Error("Enter true or false.");
  if (
    type.startsWith("integer") &&
    !(field.key === "desktop" && value === "all") &&
    (typeof value !== "number" || !Number.isSafeInteger(value))
  )
    throw new Error("Enter a whole number.");
  if (
    type.includes("float") &&
    !type.includes("array") &&
    !(field.key === "width" && value === "complement_focused") &&
    (typeof value !== "number" || !Number.isFinite(value))
  )
    throw new Error("Enter a finite number.");
  if (
    (type.startsWith("string") || type === "regex" || type === "char") &&
    typeof value !== "string"
  )
    throw new Error('Enter a quoted string, e.g. "value".');
  if (type.includes("array") || type === "[string]") {
    if (!Array.isArray(value)) throw new Error("Enter an array.");
    if (
      type.includes("float") &&
      !value.every((v) => typeof v === "number" && Number.isFinite(v) && v > 0)
    )
      throw new Error("Preset ratios must be positive finite numbers.");
    if (type.includes("string") && !value.every((v) => typeof v === "string"))
      throw new Error("Enter an array of strings.");
  }
  if (typeof value === "number") {
    if (
      /opacity/.test(field.key) &&
      (value < (field.section === "decorations.inactive.dim" ? -1 : 0) ||
        value > 1)
    )
      throw new Error("Opacity is outside its supported range.");
    if (
      [
        "width",
        "height",
        "startup_grace_ms",
        "live_previews",
        "gap",
        "segment_gap",
        "index",
      ].includes(field.key) &&
      value < 0
    )
      throw new Error("Enter a non-negative number.");
    if (field.key === "desktop" && value < 1)
      throw new Error("Desktop numbers start at 1.");
  }
  return value;
}
