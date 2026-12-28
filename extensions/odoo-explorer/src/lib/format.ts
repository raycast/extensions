import { ColumnConfig, FieldMeta, OdooRecord } from "./types";

export type Tone = "green" | "orange" | "red" | "blue" | "neutral";

const STATE_TONES: Record<string, Tone> = {
  sale: "green",
  done: "green",
  posted: "green",
  paid: "green",
  purchase: "green",
  approved: "green",
  won: "green",
  "01_in_progress": "blue",
  in_progress: "blue",
  in_payment: "blue",
  partial: "orange",
  "02_changes_requested": "orange",
  "03_approved": "green",
  "04_waiting_normal": "blue",
  draft: "orange",
  sent: "orange",
  "to approve": "orange",
  "to invoice": "orange",
  "to bill": "orange",
  pending: "orange",
  cancel: "red",
  cancelled: "red",
  "1_canceled": "red",
  overdue: "red",
  refused: "red",
  "1_done": "green",
  open: "blue",
  assigned: "blue",
};

export function stateTone(value: unknown): Tone {
  if (typeof value !== "string") {
    return "neutral";
  }
  return STATE_TONES[value.toLowerCase()] ?? "neutral";
}

export function formatMoney(value: unknown, currency?: unknown): string {
  if (value === null || value === undefined || value === false || value === "") {
    return "";
  }
  const amount = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(amount)) {
    return String(value);
  }
  const code = currencyCode(currency);
  if (code && /^[A-Z]{3}$/.test(code)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(amount);
    } catch {
      return `${new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} ${code}`;
    }
  }
  const formatted = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    amount,
  );
  return code ? `${formatted} ${code}` : formatted;
}

export function currencyCode(currency: unknown): string | undefined {
  if (Array.isArray(currency) && currency.length >= 2) {
    return String(currency[1]);
  }
  if (typeof currency === "string" && currency) {
    return currency;
  }
  return undefined;
}

export function formatMany2One(value: unknown): string {
  if (Array.isArray(value) && value.length >= 2) {
    return String(value[1]);
  }
  if (typeof value === "string") {
    return value;
  }
  return "";
}

export function formatSelection(value: unknown, meta?: FieldMeta): string {
  if (value === null || value === undefined || value === false) {
    return "";
  }
  if (meta?.selection) {
    const match = meta.selection.find(([key]) => key === String(value));
    if (match) {
      return match[1];
    }
  }
  return String(value);
}

function parseOdooDate(value: string): Date | undefined {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  const dateTime = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (dateTime) {
    return new Date(
      Date.UTC(
        Number(dateTime[1]),
        Number(dateTime[2]) - 1,
        Number(dateTime[3]),
        Number(dateTime[4]),
        Number(dateTime[5]),
        Number(dateTime[6] ?? 0),
      ),
    );
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function formatDate(value: unknown, withTime = false): string {
  if (value === null || value === undefined || value === false || value === "") {
    return "";
  }
  const date = typeof value === "string" ? parseOdooDate(value) : value instanceof Date ? value : undefined;
  if (!date) {
    return String(value);
  }
  if (withTime) {
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "2-digit" }).format(date);
}

export function formatBoolean(value: unknown): string {
  if (value === true) {
    return "Yes";
  }
  if (value === false) {
    return "No";
  }
  return "";
}

export function stripHtml(value: string): string {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncate(value: string, maxLength = 160): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength - 1)}…`;
}

export function escapeMarkdown(value: string): string {
  return value.replace(/([\]\\`*_[()!<>~|])/g, "\\$1");
}

export function formatFieldValue(value: unknown, meta?: FieldMeta): string {
  if (value === null || value === undefined || value === false || value === "") {
    return "";
  }
  const type = meta?.type;
  if (type === "many2one") {
    return formatMany2One(value);
  }
  if (type === "selection") {
    return formatSelection(value, meta);
  }
  if (type === "boolean") {
    return formatBoolean(value);
  }
  if (type === "date") {
    return formatDate(value, false);
  }
  if (type === "datetime") {
    return formatDate(value, true);
  }
  if (type === "html") {
    return truncate(stripHtml(String(value)), 300);
  }
  if (type === "binary") {
    return "[binary]";
  }
  if (type === "many2many" || type === "one2many") {
    if (Array.isArray(value)) {
      if (value.every((item) => typeof item === "number")) {
        return `${value.length} ${value.length === 1 ? "record" : "records"}`;
      }
      const names = value.map((item) => (Array.isArray(item) ? String(item[1] ?? item[0]) : String(item)));
      return truncate(names.join(", "), 200);
    }
    return String(value);
  }
  if (type === "monetary" || type === "float" || type === "integer") {
    if (typeof value === "number") {
      return type === "integer" ? String(value) : String(value);
    }
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => (Array.isArray(item) ? String(item[1] ?? item[0]) : String(item))).join(", ");
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return truncate(String(value), 200);
}

export function formatCell(
  record: OdooRecord,
  column: ColumnConfig,
  fieldMeta?: Record<string, FieldMeta>,
): { text: string; tone: Tone } {
  const value = record[column.field];
  const meta = fieldMeta?.[column.field];
  const format = column.format ?? inferFormat(meta);
  if (format === "money") {
    const currencyField = column.currencyField ?? meta?.currency_field ?? "currency_id";
    return { text: formatMoney(value, record[currencyField]), tone: "neutral" };
  }
  if (format === "date") {
    return { text: formatDate(value, false), tone: "neutral" };
  }
  if (format === "datetime") {
    return { text: formatDate(value, true), tone: "neutral" };
  }
  if (format === "boolean") {
    return { text: formatBoolean(value), tone: "neutral" };
  }
  if (format === "state") {
    const text = formatSelection(value, meta);
    return { text, tone: stateTone(value) };
  }
  if (format === "integer") {
    return { text: value === null || value === undefined || value === false ? "" : String(value), tone: "neutral" };
  }
  return { text: formatFieldValue(value, meta), tone: "neutral" };
}

export function recordTitle(
  record: OdooRecord,
  config: { titleField: string; title: string },
  meta: Record<string, FieldMeta> = {},
): string {
  const raw = formatFieldValue(record[config.titleField], meta[config.titleField]);
  if (raw && raw !== "/") {
    return raw;
  }
  const display = typeof record.display_name === "string" ? record.display_name : "";
  if (display && display !== "/") {
    return display;
  }
  return `${config.title} #${record.id}`;
}

function inferFormat(meta?: FieldMeta): ColumnConfig["format"] {
  if (!meta) {
    return "text";
  }
  if (meta.type === "date") {
    return "date";
  }
  if (meta.type === "datetime") {
    return "datetime";
  }
  if (meta.type === "boolean") {
    return "boolean";
  }
  if (meta.type === "selection") {
    return "state";
  }
  return "text";
}
