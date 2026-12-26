import { closeSync, openSync, readSync, statSync } from "node:fs";

/** What the end of a session's transcript says. Plain data, so it can be cached between widget runs. */
export type Transcript = {
  path: string;
  offset: number;
  plan: { id: string; text: string; status: string }[];
  pending: { id: string; name: string; label: string }[];
  text: string;
  recap: string;
  ask: string;
  blocking: boolean;
  interrupted: boolean;
  lastTool: string;
  repliedAt: number;
  /** A step was updated, but the list it belongs to starts before the part that was read. */
  planMissing: boolean;
};

type Block = {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: unknown;
};

const FIRST_WINDOW = 4_000_000;
const LARGEST_WINDOW = 32_000_000;
const CHUNK = 4_000_000;
const KEEP = 240;

export function emptyTranscript(path: string): Transcript {
  return {
    path,
    offset: 0,
    plan: [],
    pending: [],
    text: "",
    recap: "",
    ask: "",
    blocking: false,
    interrupted: false,
    lastTool: "",
    repliedAt: 0,
    planMissing: false,
  };
}

const string = (value: unknown) => (typeof value === "string" ? value : "");

/** One line of plain text, short enough to cache and to show in a row. */
export function oneLine(value: unknown): string {
  const line = string(value)
    .slice(0, KEEP * 4)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|`|^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > KEEP ? line.slice(0, KEEP - 1) + "…" : line;
}

function toolLabel(name: string, input: Record<string, unknown>): string {
  if (name === "AskUserQuestion") {
    const questions = Array.isArray(input.questions) ? input.questions : [];
    return oneLine((questions[0] as Record<string, unknown> | undefined)?.question);
  }
  if (string(input.description)) return oneLine(input.description);
  const file = string(input.file_path) || string(input.notebook_path);
  const short = name.startsWith("mcp__") ? name.split("__").slice(2).join(" ").replace(/_/g, " ") : name;
  return oneLine(file ? `${short} ${file.split("/").pop()}` : short);
}

function setPlan(t: Transcript, items: unknown, textKeys: string[]) {
  if (!Array.isArray(items)) return;
  t.planMissing = false;
  t.plan = items.map((item: Record<string, unknown>, i) => ({
    id: String(i + 1),
    text: oneLine(textKeys.map((key) => string(item?.[key])).find(Boolean)),
    status: string(item?.status) || "pending",
  }));
}

function onTool(t: Transcript, block: Block) {
  const name = string(block.name);
  const input = block.input ?? {};
  switch (name) {
    // The Claude desktop app's own task list and end-of-turn summary.
    case "mcp__ccd_turn__update_plan": {
      if (!input.items && t.plan.length === 0) t.planMissing = true;
      setPlan(t, input.items, ["content"]);
      const mark = (n: unknown, status: string) => {
        const step = t.plan[Number(n) - 1];
        if (step) step.status = status;
      };
      if (input.advance === true) {
        const current = t.plan.find((step) => step.status === "in_progress");
        if (current) current.status = "completed";
        const next = t.plan.find((step) => step.status === "pending");
        if (next) next.status = "in_progress";
      }
      if (Array.isArray(input.done)) input.done.forEach((n) => mark(n, "completed"));
      if (input.start !== undefined) mark(input.start, "in_progress");
      return;
    }
    case "mcp__ccd_turn__wrap_up":
      t.recap = oneLine(input.recap);
      t.ask = oneLine(input.ask);
      t.blocking = input.blocked === true;
      t.plan = [];
      t.planMissing = false;
      return;
    // Task lists of Claude Code in a terminal or an editor.
    case "TodoWrite":
      setPlan(t, input.todos, ["activeForm", "content"]);
      return;
    case "TaskUpdate": {
      const task = t.plan.find((step) => step.id === String(input.taskId));
      if (!task) t.planMissing = true;
      if (task && string(input.status)) task.status = string(input.status);
      if (string(input.status) === "deleted") t.plan = t.plan.filter((step) => step !== task);
      return;
    }
    default: {
      const label = toolLabel(name, input);
      // An answered question isn't what Claude works on next.
      t.lastTool = name === "AskUserQuestion" || name === "ExitPlanMode" ? "" : label;
      t.pending.push({ id: string(block.id), name, label });
    }
  }
}

function onToolResult(t: Transcript, block: Block) {
  t.pending = t.pending.filter((call) => call.id !== block.tool_use_id);
  const content = Array.isArray(block.content) ? (block.content[0] as Block | undefined)?.text : block.content;
  const created = /^Task #(\d+) created successfully: ([^\n]*)/.exec(string(content));
  if (created) {
    // A finished list belongs to earlier work.
    if (t.plan.every((step) => step.status === "completed")) t.plan = [];
    t.plan.push({ id: created[1], text: oneLine(created[2]), status: "pending" });
  }
}

export function readLine(t: Transcript, line: string) {
  if (!/"type":\s*"(user|assistant)"/.test(line)) return;
  let record: Record<string, unknown>;
  try {
    record = JSON.parse(line);
  } catch {
    return;
  }
  if (record.type !== "user" && record.type !== "assistant") return;
  if (record.isSidechain === true || record.isMeta === true) return;
  const message = record.message as { content?: unknown; model?: unknown } | undefined;
  // Claude Code fills some gaps with a placeholder reply. Errors use the same model name, those are worth showing.
  if (message?.model === "<synthetic>" && record.isApiErrorMessage !== true) return;
  const content = message?.content;
  const blocks: Block[] =
    typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content : [];

  for (const block of blocks) {
    if (record.type === "user") {
      if (block.type === "tool_result") onToolResult(t, block);
      if (block.type !== "text" || typeof block.text !== "string") continue;
      t.pending = [];
      if (block.text.startsWith("[Request interrupted")) {
        t.interrupted = true;
        continue;
      }
      Object.assign(t, { text: "", recap: "", ask: "", blocking: false, interrupted: false, lastTool: "" });
    } else {
      t.repliedAt = Date.parse(string(record.timestamp)) || t.repliedAt;
      if (block.type === "text" && oneLine(block.text)) {
        t.text = oneLine(block.text);
        t.interrupted = false;
      } else if (block.type === "tool_use") onTool(t, block);
    }
  }
}

function readFrom(t: Transcript, start: number, size: number, skipFirstLine: boolean) {
  const file = openSync(t.path, "r");
  try {
    let position = start;
    let rest: Buffer = Buffer.alloc(0);
    let skip = skipFirstLine;
    t.offset = start;
    while (position < size) {
      const chunk = Buffer.alloc(Math.min(CHUNK, size - position));
      const count = readSync(file, chunk, 0, chunk.length, position);
      if (count === 0) break;
      position += count;
      rest = Buffer.concat([rest, chunk.subarray(0, count)]);
      const end = rest.lastIndexOf(10);
      if (end < 0) continue;
      const lines = rest.toString("utf8", 0, end).split("\n");
      if (skip) lines.shift();
      skip = false;
      for (const line of lines) readLine(t, line);
      t.offset += end + 1;
      rest = rest.subarray(end + 1);
    }
  } finally {
    closeSync(file);
  }
}

/**
 * Transcripts grow to tens of megabytes. The first read covers only the end, later reads only what was added.
 */
export function readTranscript(path: string, known?: Transcript): Transcript {
  const size = statSync(path).size;
  if (known && known.path === path && size >= known.offset) {
    if (size === known.offset) return known;
    if (size - known.offset <= LARGEST_WINDOW) {
      const next: Transcript = structuredClone(known);
      readFrom(next, known.offset, size, false);
      return next;
    }
  }
  for (let window = FIRST_WINDOW; ; window *= 2) {
    const start = Math.max(0, size - window);
    const t = emptyTranscript(path);
    readFrom(t, start, size, start > 0);
    // Look further back when the window holds no reply, or steps of a list that starts earlier.
    if (start === 0 || window >= LARGEST_WINDOW || (t.repliedAt > 0 && !t.planMissing)) return t;
  }
}
