import type { Settings, Status } from "./vault.ts";

export const priorities = [
  "Highest",
  "High",
  "Medium",
  "Normal",
  "Low",
  "Lowest",
] as const;
export const marks = ["🔺", "⏫", "🔼", "", "🔽", "⏬"];
export const dateMarks = {
  due: "📅",
  scheduled: "⏳",
  start: "🛫",
  done: "✅",
  canceled: "❌",
  created: "➕",
};
export type DateField = keyof typeof dateMarks;
export type Span = { start: number; end: number };
export type Task = {
  path: string;
  version: string;
  line: number;
  raw: string;
  offset: number;
  symbol: string;
  status: Status;
  description: string;
  priority: number;
  dates: Partial<Record<DateField, string>>;
  spans: Partial<Record<DateField | "priority", Span>>;
  unsafe: boolean;
  revision: string;
};

export function validDate(s: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const date = new Date(s + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().startsWith(s);
}

// Consume each prefix character once, even for deeply nested blockquotes.
function contentStart(raw: string) {
  let i = raw.startsWith("\uFEFF") ? 1 : 0;
  while (raw[i] === " " || raw[i] === "\t" || raw[i] === ">") i++;
  return i;
}

const listMarker = /^(?:[-*+]|\d+[.)])[ \t]+/;
const checkbox = /^\[([^\r\n])\][ \t]+/u;

// Mask link labels, wiki targets and parenthesized destinations with one
// non-space per UTF-16 code unit. All offsets still point into the original.
// An incomplete link is ambiguous: allow viewing, but refuse to patch it.
export function outsideLinks(text: string) {
  if (!text.includes("[")) return text;
  let masked = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") {
      i++;
      continue;
    }
    if (text[i] !== "[") continue;
    const from = i;
    for (const open of ["[", "("]) {
      if (text[i] !== open) break;
      const close = open === "[" ? "]" : ")";
      let depth = 1;
      let delimiter = "";
      while (depth && ++i < text.length) {
        const char = text[i];
        if (char === "\\") i++;
        else if (delimiter) {
          if (char === delimiter) delimiter = "";
        } else if (open === "(" && char === "<") delimiter = ">";
        else if (
          open === "(" &&
          (char === '"' || char === "'") &&
          /\s/.test(text[i - 1])
        )
          delimiter = char;
        else if (char === open) depth++;
        else if (char === close) depth--;
      }
      if (depth) return;
      i++;
    }
    masked += text.slice(start, from) + "x".repeat(i - from);
    start = i;
    i--;
  }
  return masked + text.slice(start);
}
const fields = /(?:📅|📆|🗓|⏳|🛫|✅|❌|➕|🔺|⏫|🔼|🔽|⏬)\uFE0F?/gu;
const labels = new Map(
  Object.entries(dateMarks).map(([k, v]) => [v, k as DateField]),
);
labels.set("📆", "due");
labels.set("🗓", "due");

export function parseNote(
  path: string,
  version: string,
  text: string,
  config: Settings,
): Task[] {
  const tasks: Task[] = [];
  let fence = "",
    comment = "",
    header = false;
  const lines = text.split(/\r?\n/);
  for (let line = 0; line < lines.length; line++) {
    const raw = lines[line];
    const prefix = contentStart(raw);
    const content = raw.slice(prefix);
    const trimmed = content.trimEnd();
    if (!line && trimmed === "---") {
      header = true;
      continue;
    }
    if (header) {
      if (/^(---|\.\.\.)$/.test(trimmed)) header = false;
      continue;
    }
    if (fence) {
      if (
        trimmed.length >= fence.length &&
        trimmed === fence[0].repeat(trimmed.length)
      )
        fence = "";
      continue;
    }
    const list = listMarker.exec(content);
    const item = list ? content.slice(list[0].length) : content;
    if (!comment) {
      const marker = /^(`{3,}|~{3,})/.exec(item);
      if (marker) {
        fence = marker[1];
        continue;
      }
    }
    const hidden = Boolean(comment);
    for (const token of raw.matchAll(/%%|<!--|-->/g)) {
      if (comment === token[0]) comment = "";
      else if (!comment && token[0] !== "-->")
        comment = token[0] === "%%" ? "%%" : "-->";
    }
    if (hidden || !list) continue;
    const match = checkbox.exec(item);
    if (!match) continue;
    const symbol = match[1],
      status = config.statuses.get(symbol);
    if (!status || status === "NON_TASK") continue;
    const offset = prefix + list[0].length + match[0].length;
    const description = raw.slice(offset);
    const visible = outsideLinks(description);
    const metadata = visible ?? "";
    const task: Task = {
      path,
      version,
      line,
      raw,
      offset,
      symbol,
      status,
      description: "",
      priority: 3,
      dates: {},
      spans: {},
      revision: config.revision,
      unsafe:
        config.unsafe ||
        config.ambiguous.has(symbol) ||
        visible === undefined ||
        /🔁|🏁/u.test(metadata) ||
        /%%|<!--|`|\[\w+::/u.test(raw),
    };
    let end = raw.length;
    for (const m of metadata.matchAll(fields)) {
      const mark = m[0].replace("\uFE0F", "");
      const key = labels.get(mark) ?? "priority";
      const start = offset + m.index;
      let stop = start + m[0].length;
      if (task.spans[key] || !/\s/.test(raw[start - 1])) task.unsafe = true;
      if (key === "priority") task.priority = marks.indexOf(mark);
      else {
        const date = /^[ \t]*(\d{4}-\d\d-\d\d)(?=\s|$)/.exec(raw.slice(stop));
        if (!date || !validDate(date[1])) {
          task.unsafe = true;
          continue;
        }
        task.dates[key] = date[1];
        stop += date[0].length;
      }
      if (stop < raw.length && !/\s/.test(raw[stop])) task.unsafe = true;
      task.spans[key] = { start, end: stop };
      end = Math.min(end, start);
    }
    const tail = metadata.search(/(?:^|\s)(?=🆔|⛔|🔁|🏁|\^[\w-]+\s*$)/u);
    if (tail >= 0) end = Math.min(end, offset + tail);
    task.description = raw.slice(offset, end).trimEnd();
    if (
      !task.description ||
      task.description.includes("\0") ||
      ![" ", "x", "X", "/", "-"].includes(symbol) ||
      config.statuses.get(" ") !== "TODO" ||
      config.statuses.get("x") !== "DONE" ||
      config.statuses.get("-") !== "CANCELLED" ||
      [" ", "x", "-"].some((mark) => config.ambiguous.has(mark)) ||
      (task.dates.done && status !== "DONE") ||
      (task.dates.canceled && status !== "CANCELLED")
    )
      task.unsafe = true;
    tasks.push(task);
  }
  return tasks;
}
