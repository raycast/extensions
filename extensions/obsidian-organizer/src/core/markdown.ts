import type { Settings, Status } from "./vault.ts";

export const priorities = ["Highest", "High", "Medium", "Normal", "Low", "Lowest"] as const;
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

// Tab stops belong to the line, while indentation is relative to the quote.
function linePrefix(raw: string, base = 0) {
  let i = raw.startsWith("\uFEFF") ? 1 : 0;
  const columns: number[] = [];
  let column = base;
  while (i < raw.length) {
    if (raw[i] === ">") {
      columns.push(column - base);
      column++;
      // A quote consumes at most one column of following whitespace.
      // Expand the actual space or tab on the next iteration.
      base = column + (raw[i + 1] === " " || raw[i + 1] === "\t" ? 1 : 0);
    } else if (raw[i] === " ") column++;
    else if (raw[i] === "\t") column += 4 - (column % 4);
    else break;
    i++;
  }
  columns.push(column - base);
  return { offset: i, columns, base };
}

const listMarker = /^([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const checkbox = /^\[([^\r\n])\][ \t]+/u;
const fenceMarker = /^(`{3,}|~{3,})/;
type Fence = { marker: string; margins: number[]; end?: number };

// A thematic break takes precedence over a list. Scan its possible suffix
// once, including when it occurs after a different container marker.
function ruleLength(text: string) {
  const end = text.trimEnd();
  const mark = end.at(-1);
  if (mark !== "-" && mark !== "*" && mark !== "_") return 0;
  let count = 0,
    i = end.length;
  while (i > 0) {
    const ch = text[i - 1];
    if (ch === mark) count++;
    else if (ch !== " " && ch !== "\t") break;
    i--;
  }
  return count >= 3 ? text.length - i : 0;
}

export function hardBreak(text: string) {
  let i = text.length;
  while (i && text[i - 1] === "\\") i--;
  return (text.length - i) % 2 === 1;
}

// Track list indentation separately at each quote depth. Entering a nested
// quote must not discard its parent list. Dedenting out of a list does end
// the quotes inside it, even if another quote begins on the same line.
function listContext(lists: number[][], columns: number[]) {
  for (const [depth, column] of columns.entries()) {
    const stack = (lists[depth] ??= []);
    while (stack.length && column < stack[stack.length - 1]) {
      stack.pop();
      lists.length = depth + 1;
    }
    if (column >= (stack.at(-1) ?? 0) + 4) return;
  }
  lists.length = columns.length;
  return lists[columns.length - 1];
}

// List continuation columns are measured from the containing quote. A tab
// advances to the next four-column stop, not just one character.
function continuation(indent: number, marker: string) {
  let column = indent;
  for (const char of marker) column += char === "\t" ? 4 - (column % 4) : 1;
  return column;
}

// A list item can immediately open another list or quote, e.g. "- > ~~~".
// Consume the entire prefix before looking for either a fence or a checkbox.
function itemContent(content: string, lists: number[][], columns: number[], base: number) {
  let stack = listContext(lists, columns);
  if (!stack) return;
  let indent = columns[columns.length - 1];
  let item = content;
  let list = false;
  const rule = ruleLength(content);
  while (true) {
    if (item.length <= rule) return;
    const marker = listMarker.exec(item);
    if (!marker) return { item, list };
    const end = indent + marker[1].length;
    indent = continuation(base + end, marker[2]) - base;
    // Only one to four columns of padding belong to the marker. With
    // more, one column opens the list and the rest starts indented code.
    if (indent - end > 4 || marker[0].length === item.length) {
      stack.push(end + 1);
      return;
    }
    stack.push(indent);
    list = true;
    item = item.slice(marker[0].length);
    if (item.startsWith(">")) {
      const nested = linePrefix(item, base + indent);
      base = nested.base;
      if (nested.columns.some((column) => column >= 4)) return;
      for (let i = 1; i < nested.columns.length; i++) {
        stack = [];
        lists.push(stack);
      }
      indent = nested.columns[nested.columns.length - 1];
      list = false;
      item = item.slice(nested.offset);
    }
  }
}

function closes(text: string, marker: string) {
  return text.length >= marker.length && text === marker[0].repeat(text.length);
}

// Some notes place an unindented example directly between a list opener
// and a bare closing fence. Only accept a contiguous example with a matching
// end. A pair of independent fences following a sibling belongs to that sibling's context.
function flatExampleEnd(lines: string[], first: number, marker: string) {
  if (!/^[-+*] \[.\] /u.test(lines[first] ?? "")) return;
  for (let i = first + 1; i < lines.length; i++) {
    const text = lines[i].trimEnd();
    if (closes(text, marker)) {
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j].trimEnd();
        if (fenceMarker.test(next)) {
          if (closes(next, text)) return;
          break;
        }
        if (listMarker.test(next) && fenceMarker.test(next.replace(listMarker, ""))) break;
      }
      return i;
    }
    if (!/^[-+*] \[.\] /u.test(text) && !/^(?:`+|~+)$/.test(text)) return;
  }
}

// Whichever opens first wins. Backticks inside a comment are literal, and
// comment delimiters inside a matched code span are literal. Index possible
// closers once so unmatched runs never trigger repeated suffix scans.
function commentAfter(raw: string, comment: string) {
  if (!comment && !raw.includes("%%") && !raw.includes("<!--")) return "";
  const tokens = [...raw.matchAll(/`+|%%|<!--|-->/g)];
  const next = new Map<number, number>();
  const pairs: (number | undefined)[] = [];
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (tokens[i][0][0] !== "`") continue;
    const size = tokens[i][0].length;
    pairs[i] = next.get(size);
    next.set(size, i);
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i][0];
    if (comment) {
      if (token === comment) comment = "";
    } else if (token === "<!--") comment = "-->";
    else if (token === "%%") comment = "%%";
    else i = pairs[i] ?? i;
  }
  return comment;
}

// Only the original text can identify a trailing block ID. A link mask
// must never turn a footnote such as ^[1] into an identifier.
export function blockIdStart(text: string) {
  return text.search(/(?:^|[ \t])\^[\w-]+[ \t]*$/);
}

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
        else if (open === "(" && (char === '"' || char === "'") && /\s/.test(text[i - 1])) delimiter = char;
        else if (char === open) depth++;
        else if (char === close) depth--;
      }
      if (depth) return;
      i++;
    }
    masked += text.slice(start, from) + ".".repeat(i - from);
    start = i;
    i--;
  }
  return masked + text.slice(start);
}
const fields = /(?:📅|📆|🗓|⏳|🛫|✅|❌|➕|🔺|⏫|🔼|🔽|⏬)\uFE0F?/gu;
const labels = new Map(Object.entries(dateMarks).map(([k, v]) => [v, k as DateField]));
labels.set("📆", "due");
labels.set("🗓", "due");

// Only split off a suffix if every token is accounted for. Otherwise a
// description edit would leave invisible prose or tags behind in the note.
function metadataOnly(task: Task, start: number, stop: number) {
  const spans = Object.values(task.spans).sort((a, b) => a.start - b.start);
  function idsOnly(text: string) {
    return text
      .trim()
      .split(/\s+/u)
      .every((token, i, tokens) => {
        if (!token) return true;
        if (i % 2 === 0) return (token === "🆔" || token === "⛔") && i + 1 < tokens.length;
        return tokens[i - 1] === "🆔" ? /^[\w-]+$/.test(token) : /^[\w-]+(?:,[\w-]+)*$/.test(token);
      });
  }
  for (const span of spans) {
    if (!idsOnly(task.raw.slice(start, span.start))) return false;
    start = span.end;
  }
  return idsOnly(task.raw.slice(start, stop));
}

export function parseNote(path: string, version: string, text: string, config: Settings): Task[] {
  const tasks: Task[] = [];
  let fence: Fence | undefined;
  const lists: number[][] = [];
  let comment = "",
    header = false;
  const lines = text.split(/\r?\n/);
  for (let line = 0; line < lines.length; line++) {
    const raw = lines[line];
    const { offset: prefix, columns, base } = linePrefix(raw);
    const indent = columns[columns.length - 1];
    const content = raw.slice(prefix);
    const trimmed = content.trimEnd();
    if (
      !line &&
      raw.replace(/^\uFEFF/, "").trimEnd() === "---" &&
      lines.some((value, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(value))
    ) {
      header = true;
      continue;
    }
    if (header) {
      if (/^(---|\.\.\.)[ \t]*$/.test(raw)) header = false;
      continue;
    }
    if (fence) {
      if (fence.end !== undefined) {
        if (line === fence.end) fence = undefined;
        continue;
      }
      const { margins } = fence;
      const depth = margins.length - 1;
      if (
        columns.length >= margins.length &&
        margins.every(
          (margin, i) => columns[i] >= margin || (i === depth && columns.length === margins.length && !trimmed),
        )
      ) {
        if (columns.length === margins.length && indent <= margins[depth] + 3 && closes(trimmed, fence.marker))
          fence = undefined;
        continue;
      }
      fence = undefined;
    }
    if (!trimmed) {
      if (lists.length > columns.length) lists.length = columns.length;
      continue;
    }
    const current = comment ? undefined : itemContent(content, lists, columns, base);
    if (!comment && !current) continue;
    if (current) {
      const { item, list } = current;
      const marker = fenceMarker.exec(item)?.[1];
      if (marker && !(marker.startsWith("`") && item.includes("`", marker.length))) {
        fence = {
          marker,
          // Fences can shift up to three columns within their container.
          margins: lists.map((stack) => stack.at(-1) ?? 0),
          end: list ? flatExampleEnd(lines, line + 1, marker) : undefined,
        };
        continue;
      }
    }
    comment = commentAfter(raw, comment);
    if (!current?.list) continue;
    const { item } = current;
    const match = checkbox.exec(item);
    if (!match) continue;
    const symbol = match[1],
      status = config.statuses.get(symbol);
    if (!status || status === "NON_TASK") continue;
    const offset = raw.length - item.length + match[0].length;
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
        hardBreak(raw) ||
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
    const tail = metadata.search(/(?:^|\s)(?=🆔|⛔|🔁|🏁)/u);
    if (tail >= 0) end = Math.min(end, offset + tail);
    const block = blockIdStart(description);
    if (block >= 0) end = Math.min(end, offset + block);
    const stop = block >= 0 ? offset + block : raw.length;
    if (end < stop && !metadataOnly(task, end, stop)) {
      task.description = description.trimEnd();
      task.unsafe = true;
    } else task.description = raw.slice(offset, end).trimEnd();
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
