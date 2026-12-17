import { parse } from "smol-toml";
import schema from "./settings-schema.json";
export const settings = schema;
export type Setting = (typeof schema)[number];
export function validateValue(field: Setting, raw: string) {
  const parsed = parse(`value = ${raw}`);
  if (Object.keys(parsed).length !== 1)
    throw new Error("Enter a single TOML value.");
  const value = parsed.value;
  const type = field.type.toLowerCase();
  if (
    type === "number/string" &&
    !(typeof value === "number" && Number.isFinite(value)) &&
    !(typeof value === "string" && value.toLowerCase() === "auto")
  )
    throw new Error('Enter a finite radius or "auto".');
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
  if (type === "char" && typeof value === "string" && [...value].length !== 1)
    throw new Error("Enter exactly one Unicode character.");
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
    if (type.startsWith("positive") && value <= 0)
      throw new Error("Enter a positive number.");
    const range = type.match(/^float \((-?[\d.]+)(?:–| to )([\d.]+)\)$/);
    if (range && (value < Number(range[1]) || value > Number(range[2])))
      throw new Error(`Enter a number between ${range[1]} and ${range[2]}.`);
    if (field.key === "horizontal_mouse_warp" && Math.abs(value) !== 1)
      throw new Error("Enter -1 or 1.");
    if (
      type === "integer (px)" &&
      field.key !== "horizontal_mouse_warp_offset" &&
      (value < 0 || value > 65535)
    )
      throw new Error("Enter a pixel count between 0 and 65535.");
    if (
      [
        "radius",
        "fingers_count",
        "overview_fingers",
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
