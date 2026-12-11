import { basename } from "node:path";
import { splitName } from "../filesystem/names";

export interface RenderContext {
  fileName: string;
  folderPath: string;
  now?: Date;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Replaces {{name}}, {{folder}}, {{date}} and {{year}}. Unknown placeholders stay as they are. */
export function renderTemplate(content: string, context: RenderContext): string {
  const now = context.now ?? new Date();
  const values: Record<string, string> = {
    name: splitName(context.fileName).base,
    folder: basename(context.folderPath) || "Project",
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    year: String(now.getFullYear()),
  };
  return content.replace(/\{\{(name|folder|date|year)\}\}/g, (_, key: string) => values[key]);
}
