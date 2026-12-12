import { Clipboard, showHUD } from "@raycast/api";

export function cleanCsv(input: string): string {
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const line of input.split(/\r?\n/)) {
    const cells = line.split(",").map((cell) => cell.trim());
    if (cells.every((cell) => cell.length === 0)) continue;
    const row = cells.join(",");
    if (seen.has(row)) continue;
    seen.add(row);
    rows.push(row);
  }
  return rows.join("\n");
}

export default async function Command() {
  const text = await Clipboard.readText();
  if (!text || text.trim().length === 0) {
    await showHUD("Clipboard is empty — copy CSV text first");
    return;
  }
  const cleaned = cleanCsv(text);
  await Clipboard.copy(cleaned);
  const count = cleaned.length === 0 ? 0 : cleaned.split("\n").length;
  await showHUD(`CSV cleaned: ${count} row${count === 1 ? "" : "s"} copied`);
}
