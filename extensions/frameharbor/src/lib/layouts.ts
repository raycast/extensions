import type { Layout } from "../cli/documents";

export const CUSTOM_LAYOUT = "custom";

/** The config stores either a preset id or a template, and a template may equal a preset's. */
export function findPreset(layout: string, presets: Layout[]): Layout | undefined {
  return presets.find((preset) => preset.id === layout || preset.template === layout);
}

export function layoutLabel(layout: string, presets: Layout[]): string {
  return findPreset(layout, presets)?.name ?? layout;
}
