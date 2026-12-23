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

// Offsets are UTF-16 indices into the original line, including quote/list prefixes.
const checkbox =
  /^(?:\uFEFF)?(?:[ \t]*>[ \t]*)*[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[([^\r\n])\][ \t]+/u;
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
    const trimmed = raw.replace(/^(?:\uFEFF)?(?:\s*>\s*)*\s*/, "").trimEnd();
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
    if (!comment) {
      const marker = /^(`{3,}|~{3,})/.exec(trimmed);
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
    if (hidden) continue;
    const match = checkbox.exec(raw);
    if (!match) continue;
    const symbol = match[1],
      status = config.statuses.get(symbol);
    if (!status || status === "NON_TASK") continue;
    const offset = match[0].length;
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
        /🔁|🏁|%%|<!--|`|\[\w+::/u.test(raw),
    };
    let end = raw.length;
    for (const m of raw.matchAll(fields)) {
      const mark = m[0].replace("\uFE0F", "");
      const key = labels.get(mark) ?? "priority";
      const start = m.index;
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
    const body = raw.slice(offset, end);
    task.description = body
      .split(/(?:^|\s)(?=🆔|⛔|🔁|🏁|\^[\w-]+\s*$)/u)[0]
      .trimEnd();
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
