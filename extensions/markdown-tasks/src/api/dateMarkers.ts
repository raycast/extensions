/** Task date markers: Obsidian Tasks emoji (`📅 2026-12-15`) or Dataview fields (`[due:: 2026-12-15]`). */

/** Obsidian Tasks emoji markers. */
export const MARKERS = {
  start: "🛫",
  scheduled: "⏳",
  due: "📅",
  created: "➕",
  done: "✅",
  cancelled: "❌",
} as const;
export type DateField = keyof typeof MARKERS;

/** Dataview inline field names, as Obsidian Tasks writes them. */
export const DATAVIEW_KEYS: Record<DateField, string> = {
  start: "start",
  scheduled: "scheduled",
  due: "due",
  created: "created",
  done: "completion",
  cancelled: "cancelled",
};

/** How new dates are written. Both formats are always read. */
export type DateFormat = "emoji" | "dataview";
let writeFormat: DateFormat = "emoji";

export function setDateFormat(format: DateFormat): void {
  writeFormat = format;
}

export const FIELDS: DateField[] = ["start", "scheduled", "due", "created", "done", "cancelled"];

export const DATE = "(\\d{4}-\\d{2}-\\d{2})";

/** Source matching one date field in either format, e.g. `📅 2026-12-15` or `[due:: 2026-12-15]`. */
export function markerSource(field: DateField): string {
  const emoji = `${MARKERS[field]}\\uFE0F?\\s*${DATE}`;
  const dataview = `[\\[(]\\s*${DATAVIEW_KEYS[field]}::\\s*${DATE}\\s*[\\])]`;
  return `(?:${emoji}|${dataview})`;
}

export const ANY_MARKER = new RegExp(FIELDS.map(markerSource).join("|"), "gu");

/** The format a line already uses, so an edit never mixes formats on one line. */
export function formatOf(line: string): DateFormat | undefined {
  const first = line.match(new RegExp(ANY_MARKER.source, "u"))?.[0];
  if (!first) return undefined;
  return /^[[(]/.test(first) ? "dataview" : "emoji";
}

/** Format for a new date on `line`: the line's own format, else the preference. */
export function lineFormat(line: string): DateFormat {
  return formatOf(line) ?? writeFormat;
}

export function dateToken(field: DateField, value: string, format: DateFormat = writeFormat): string {
  return format === "dataview" ? `[${DATAVIEW_KEYS[field]}:: ${value}]` : `${MARKERS[field]} ${value}`;
}

/** Rewrites every date on `line` in `format`. */
export function convertDates(line: string, format: DateFormat): string {
  let out = line;
  for (const field of FIELDS) {
    out = out.replace(new RegExp(markerSource(field), "gu"), (_m, a?: string, b?: string) =>
      dateToken(field, (a ?? b) as string, format)
    );
  }
  return out;
}
