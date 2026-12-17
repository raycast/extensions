// Parsing for the CSV that `yc tools run search.<type>` returns in
// `csv_results`. Shapes measured on yc 0.0.32:
// - RFC 4180: fields quoted with ", quotes doubled, newlines allowed in quotes.
// - Cells that start with "http", "[" or "{" may carry a leading "'" (a
//   spreadsheet formula-injection guard), e.g. 'https://…/avatar.jpg.
// - Link cells are markdown: [Product Hunt](https://bookface…/company/697).
//   Multi-value link cells hold several, each wrapped in quotes and joined by
//   ", ":  "[Ryan Hoover](…/user/9191)", "[Cristina Bunea](…/user/332398)".
// - Experience cells hold a JSON array: '[{"link":"[Product Hunt](…)"}, …].

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// A cell a spreadsheet would run as a formula gets a leading "'". yc guards
// some cells itself, but not every formula prefix, so exports guard again.
function guardCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// Re-serialize CSV text with every formula-led cell neutralized.
export function guardCsvFormulas(text: string): string {
  return parseCsv(text)
    .map((row) => row.map(guardCell).join(",") + "\n")
    .join("");
}

// Rows as objects keyed by the header line. Missing trailing cells are "".
export function parseCsvRecords(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  return rows
    .filter((r) => r.some((c) => c !== ""))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, cleanCell(r[i] ?? "")])));
}

// Drop the formula-injection "'" guard and treat yc's placeholders as empty.
export function cleanCell(s: string): string {
  const t = s.trim();
  const unguarded = /^'[[{h]/.test(t) ? t.slice(1) : t;
  return unguarded === "Unspecified" ? "" : unguarded;
}

export type MarkdownLink = { text: string; url: string };

const MD_LINK = /\[((?:\\.|[^\]\\])*)\]\((https?:\/\/[^)\s]+)\)/g;

// Every [text](url) in a cell, with "\[" / "\]" escapes in the text undone.
export function markdownLinks(s: string): MarkdownLink[] {
  return [...s.matchAll(MD_LINK)].map((m) => ({ text: m[1].replace(/\\(.)/g, "$1"), url: m[2] }));
}

// The record id in a Bookface person or company URL, and only there:
// https://bookface.ycombinator.com/user/9191 → 9191 for "user". Any other
// host, path or kind is not a record link and gets undefined.
const RECORD_PATH = { user: /^\/user\/(\d+)\/?$/, company: /^\/company\/(\d+)\/?$/ };
export function bookfaceRecordId(url: string, kind: "user" | "company"): number | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "bookface.ycombinator.com") return undefined;
  const m = parsed.pathname.match(RECORD_PATH[kind]);
  const id = m ? Number(m[1]) : undefined;
  return id && Number.isSafeInteger(id) ? id : undefined;
}
