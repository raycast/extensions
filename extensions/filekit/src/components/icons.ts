import { Color, Icon, type Image } from "@raycast/api";
import type { FileTemplate, TemplateCategory } from "../lib/templates/types";

/** Each template category has its own tint, so the New File list scans at a glance. */
const CATEGORY_TINT: Record<TemplateCategory, Color> = {
  General: Color.Blue,
  Programming: Color.Purple,
  Web: Color.Orange,
  Config: Color.Yellow,
  DevOps: Color.Green,
  Git: Color.Red,
  Docs: Color.Blue,
  Database: Color.Magenta,
  Custom: Color.SecondaryText,
};

export function templateIcon(template: FileTemplate): Image.ImageLike {
  const source = (Icon as Record<string, Image.Source>)[template.icon] ?? Icon.Document;
  return { source, tintColor: CATEGORY_TINT[template.category] };
}
