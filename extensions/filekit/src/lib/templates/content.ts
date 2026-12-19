import { renderTemplate } from "./render";
import type { FileTemplate } from "./types";

export function starterContent(
  template: FileTemplate | undefined,
  fileName: string,
  folderPath: string,
  include: boolean,
): string {
  if (!template || !include) {
    return "";
  }
  return renderTemplate(template.content, { fileName, folderPath });
}
