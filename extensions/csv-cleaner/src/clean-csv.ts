import { Clipboard, showHUD } from "@raycast/api";

type Cell = { value: string; quoted: boolean };

function parseCsv(input: string): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let value = "";
  let quoted = false;
  let inQuotes = false;
  let fieldStarted = false;

  const endField = () => {
    row.push({ value: quoted ? value : value.trim(), quoted });
    value = "";
    quoted = false;
    fieldStarted = false;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        value += char;
      }
      continue;
    }
    if (char === '"' && !fieldStarted && value.trim().length === 0) {
      inQuotes = true;
      quoted = true;
      fieldStarted = true;
      value = "";
    } else if (char === ",") {
      endField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      endRow();
    } else {
      value += char;
      if (char.trim().length > 0) fieldStarted = true;
    }
  }
  if (inQuotes || fieldStarted || value.length > 0 || row.length > 0) {
    endRow();
  }
  return rows;
}

function serializeCell(cell: Cell): string {
  if (cell.quoted || /[",\r\n]/.test(cell.value)) {
    return `"${cell.value.replace(/"/g, '""')}"`;
  }
  return cell.value;
}

export function cleanCsvRows(input: string): string[] {
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const cells of parseCsv(input)) {
    if (cells.every((cell) => cell.value.trim().length === 0)) continue;
    const row = cells.map(serializeCell).join(",");
    if (seen.has(row)) continue;
    seen.add(row);
    rows.push(row);
  }
  return rows;
}

export function cleanCsv(input: string): string {
  return cleanCsvRows(input).join("\n");
}

export default async function Command() {
  try {
    const text = await Clipboard.readText();
    if (!text || text.trim().length === 0) {
      await showHUD("Clipboard is empty — copy CSV text first");
      return;
    }
    const rows = cleanCsvRows(text);
    await Clipboard.copy(rows.join("\n"));
    const count = rows.length;
    await showHUD(`CSV cleaned: ${count} row${count === 1 ? "" : "s"} copied`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      await showHUD(`Failed to clean CSV: ${message}`);
    } catch {
      // HUD itself failed; nothing else can surface the error in a no-view command.
    }
  }
}
