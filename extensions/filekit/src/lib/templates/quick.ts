import { hasRealExtension } from "../filesystem/names";
import { defaultNameFor, matchTemplateForName } from "./registry";
import type { FileTemplate } from "./types";

/** Decides the filename and template for what the user typed in Quick New File. */
export function planQuickFile(
  typed: string,
  templates: readonly FileTemplate[],
  defaultTemplate: FileTemplate,
  defaultBase: string,
): { name: string; template?: FileTemplate } {
  const trimmed = typed.trim();
  if (!trimmed) {
    return { name: defaultNameFor(defaultTemplate, defaultBase), template: defaultTemplate };
  }
  const match = matchTemplateForName(templates, trimmed);
  if (match) {
    return { name: trimmed, template: match };
  }
  if (hasRealExtension(trimmed) || (trimmed.startsWith(".") && !trimmed.slice(1).includes("."))) {
    // Unknown extension or dotfile: create it empty, exactly as typed.
    return { name: trimmed };
  }
  if (defaultTemplate.extension) {
    return { name: `${trimmed}.${defaultTemplate.extension}`, template: defaultTemplate };
  }
  return { name: trimmed };
}
