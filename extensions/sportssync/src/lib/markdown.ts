export const escapeMarkdown = (text: string) => text.replace(/[\\|*_`[\]<>~]/g, "\\$&");

/** `align` is one of ":--", ":-:" or "--:" per column. Cells must already be escaped. */
export function markdownTable(header: string[], align: string[], rows: string[][]): string {
  return [header, align, ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}
