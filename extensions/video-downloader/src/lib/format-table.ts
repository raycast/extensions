import type { Format } from "../types.js";

type FormatRow = Partial<
  Pick<
    Format,
    "format_id" | "resolution" | "fps" | "ext" | "vcodec" | "acodec" | "tbr" | "protocol" | "language" | "format_note"
  >
>;

const COLUMNS: [header: string, cell: (f: FormatRow) => unknown][] = [
  ["id", (f) => f.format_id],
  ["resolution", (f) => f.resolution],
  ["fps", (f) => roundTo(f.fps, 2)],
  ["ext", (f) => f.ext],
  ["vcodec", (f) => f.vcodec],
  ["acodec", (f) => f.acodec],
  ["kbps", (f) => roundTo(f.tbr, 0)],
  ["protocol", (f) => f.protocol],
  ["language", (f) => f.language],
  ["note", (f) => f.format_note],
];

function roundTo(value: number | null | undefined, digits: number) {
  return typeof value === "number" ? Number(value.toFixed(digits)) : undefined;
}

export function formatFormatsTable(formats: FormatRow[]): string {
  const rows = [
    COLUMNS.map(([header]) => header),
    ...formats.map((f) => COLUMNS.map(([, cell]) => String(cell(f) ?? "-"))),
  ];
  const widths = COLUMNS.map((_, i) => Math.max(...rows.map((row) => row[i].length)));
  return rows
    .map((row) =>
      row
        .map((value, i) => value.padEnd(widths[i]))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}
