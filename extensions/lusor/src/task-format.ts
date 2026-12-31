import type { Lusor } from "@lusor/sdk";

export type TaskStep = {
  index: number;
  tool: string;
  label: string;
  status: "running" | "done" | "error";
  preview?: string;
};

export type DoneColumn = {
  key: string;
  label: string;
};

export type DoneResult = {
  title?: string;
  summary?: string;
  rows?: Record<string, unknown>[];
  columns?: DoneColumn[];
};

export type TaskTimeline = {
  prompt?: string;
  promptContainsKey: boolean;
  deviceId?: string;
  plan: string[];
  activeNext?: string;
  steps: TaskStep[];
  doneResult?: DoneResult;
};

export const taskTitles = {
  processing: "Queued or running",
  awaiting_human: "Waiting for you",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Stopped",
} satisfies Record<Lusor.AgentTaskStatus["status"], string>;

export function isActiveTaskStatus(status: Lusor.AgentTaskStatus["status"]): boolean {
  return status === "processing" || status === "awaiting_human";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function redact(text: string, secret: string): string {
  return secret ? text.replaceAll(secret, "[redacted]") : text;
}

function collapseLine(text: string, maxLength = 160): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed;
  return `${collapsed.slice(0, maxLength - 3).trimEnd()}...`;
}

export function escapeMarkdownInline(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!|<>~=:])/g, "\\$1");
}

export function escapeMarkdownBlock(text: string, secret = ""): string {
  const redacted = redact(text, secret).replace(/\r\n?/g, "\n");
  const lines = redacted.split("\n").map((line) => escapeMarkdownInline(line.trim()));
  const collapsed: string[] = [];
  for (const line of lines) {
    if (line === "" && (collapsed.length === 0 || collapsed[collapsed.length - 1] === "")) {
      continue;
    }
    collapsed.push(line);
  }
  while (collapsed[collapsed.length - 1] === "") {
    collapsed.pop();
  }
  return collapsed.join("\n");
}

function escapeTableCell(text: string): string {
  return escapeMarkdownInline(text.replace(/\s+/g, " ").trim());
}

function isValidHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value || /[\r\n\t\s]/.test(value)) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isSafeId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,128}$/.test(value);
}

const SKILL_FRONTMATTER_PATTERN = /^\s*(?:---\s*\r?\n)?name:\s*\S+[\s\S]*?\r?\ndescription:\s*\S+/i;
const MAX_COMPACT_TABLE_COLUMNS = 2;
const MAX_COMPACT_CELL_LENGTH = 28;
const MAX_COMPACT_ROW_LENGTH = 48;

function isInternalSkillRead(tool: string, args: unknown, rawResult?: string): boolean {
  if (tool !== "read") return false;
  if (isRecord(args)) {
    const filePath = nonEmptyString(args.path);
    if (filePath && filePath.toLowerCase().startsWith("skill://")) return true;
  }
  if (rawResult && SKILL_FRONTMATTER_PATTERN.test(rawResult)) return true;
  return false;
}

function isRejectedDoneCompletion(data: Record<string, unknown>, rawResult: string | undefined): boolean {
  if (data.is_error === true) return true;
  if (isRecord(data.result_data) && data.result_data.accepted === false) return true;
  if (rawResult && /^done\(\)\s+rejected/i.test(rawResult)) return true;
  return false;
}

function dedupeFinishSteps(rawSteps: readonly TaskStep[]): TaskStep[] {
  let lastDoneIndex = -1;
  let mergedPreview: string | undefined;
  for (let i = 0; i < rawSteps.length; i += 1) {
    const step = rawSteps[i];
    if (step && step.tool === "done") {
      lastDoneIndex = i;
      if (step.preview) mergedPreview = step.preview;
    }
  }

  const normalized: TaskStep[] = [];
  for (let i = 0; i < rawSteps.length; i += 1) {
    const step = rawSteps[i];
    if (!step) continue;
    if (step.tool === "done") {
      if (i !== lastDoneIndex) continue;
      normalized.push({
        ...step,
        index: normalized.length + 1,
        preview: step.preview ?? mergedPreview,
      });
      continue;
    }
    normalized.push({
      ...step,
      index: normalized.length + 1,
    });
  }
  return normalized;
}

function humanizeKey(key: string): string {
  const cleaned = key
    .replace(/^lusor_/, "")
    .replace(/^device_/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!cleaned) return key;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function compactTarget(args: Record<string, unknown> | undefined, secret: string): string | undefined {
  if (!args) return undefined;
  const direct =
    nonEmptyString(args.text) ??
    nonEmptyString(args.label) ??
    nonEmptyString(args.desc) ??
    nonEmptyString(args.describe);
  if (direct) return collapseLine(redact(direct, secret), 48);
  const selector = isRecord(args.selector) ? args.selector : isRecord(args.target) ? args.target : undefined;
  if (!selector) return undefined;
  const nested =
    nonEmptyString(selector.text) ??
    nonEmptyString(selector.label) ??
    nonEmptyString(selector.desc) ??
    nonEmptyString(selector.describe);
  return nested ? collapseLine(redact(nested, secret), 48) : undefined;
}

export function formatActionLabel(tool: string, args: unknown, secret = ""): string {
  const obj = isRecord(args) ? args : undefined;
  switch (tool) {
    case "phone_screenshot":
    case "device_screenshot":
      return "Take screenshot";
    case "phone_snapshot":
    case "phone_text":
    case "phone_visible":
    case "phone_count":
    case "device_snapshot":
    case "device_textContent":
    case "device_isVisible":
    case "device_count":
      return "Read screen";
    case "phone_tap":
    case "device_tap": {
      const target = compactTarget(obj, secret);
      return target ? `Tap "${target}"` : "Tap";
    }
    case "phone_longTap":
    case "device_longTap":
    case "device_long_tap": {
      const target = compactTarget(obj, secret);
      return target ? `Long tap "${target}"` : "Long tap";
    }
    case "phone_type":
    case "device_fill":
    case "device_type": {
      const selector = obj && isRecord(obj.selector) ? obj.selector : undefined;
      const target =
        nonEmptyString(selector?.text) ??
        nonEmptyString(selector?.desc) ??
        nonEmptyString(selector?.label) ??
        nonEmptyString(obj?.label) ??
        nonEmptyString(obj?.desc);
      return target ? `Type into "${collapseLine(redact(target, secret), 48)}"` : "Type";
    }
    case "phone_scroll":
    case "device_scroll": {
      const direction = nonEmptyString(obj?.direction);
      return direction ? `Scroll ${direction.toLowerCase()}` : "Scroll";
    }
    case "phone_swipe":
    case "device_swipe": {
      const direction = nonEmptyString(obj?.direction);
      return direction ? `Swipe ${direction.toLowerCase()}` : "Swipe";
    }
    case "phone_open":
    case "device_openApp":
    case "device_open_app": {
      const app = nonEmptyString(obj?.app) ?? nonEmptyString(obj?.name) ?? nonEmptyString(obj?.package);
      if (!app && nonEmptyString(obj?.url)) return "Open URL";
      return app ? `Open app "${collapseLine(redact(app, secret), 48)}"` : "Open app";
    }
    case "phone_goto":
      return "Go to screen";
    case "device_goto":
      return "Open URL";
    case "phone_press":
    case "device_press":
    case "device_key": {
      const key = nonEmptyString(obj?.key);
      return key ? `Press key ${collapseLine(redact(key, secret), 24)}` : "Press key";
    }
    case "phone_back":
    case "device_back":
      return "Back";
    case "phone_home":
    case "device_pressHome":
    case "device_home":
      return "Home";
    case "phone_wait":
    case "device_wait":
      return "Wait";
    case "check_image":
      return "Check screen";
    case "codemode":
      return "Run script";
    case "done":
      return "Finish";
    default:
      return humanizeKey(redact(tool, secret).replace(/^phone_/, ""));
  }
}

function extractDoneResult(source: unknown, secret = ""): DoneResult | undefined {
  if (!isRecord(source)) return undefined;
  const title = nonEmptyString(source.title);
  const summary = nonEmptyString(source.summary);
  const rawRows = Array.isArray(source.rows) ? source.rows.filter(isRecord) : undefined;
  const rows = rawRows && rawRows.length > 0 ? rawRows : undefined;

  let columns: DoneColumn[] | undefined;
  if (Array.isArray(source.columns)) {
    const parsed: DoneColumn[] = [];
    for (const item of source.columns) {
      if (!isRecord(item)) continue;
      const key = nonEmptyString(item.key);
      if (!key) continue;
      const explicitLabel = nonEmptyString(item.label);
      parsed.push({
        key,
        label: explicitLabel ? redact(explicitLabel, secret) : humanizeKey(redact(key, secret)),
      });
    }
    if (parsed.length > 0) columns = parsed;
  } else if (Array.isArray(source.schema)) {
    const parsed: DoneColumn[] = [];
    for (const item of source.schema) {
      const key = nonEmptyString(item);
      if (key) parsed.push({ key, label: humanizeKey(redact(key, secret)) });
    }
    if (parsed.length > 0) columns = parsed;
  }

  if (!summary && !rows) return undefined;
  return { title, summary, rows, columns };
}

function extractProgress(data: Record<string, unknown>): { plan?: string[]; next?: string } {
  const args = isRecord(data.args) ? data.args : undefined;
  const progress = isRecord(args?.progress) ? args.progress : isRecord(data.progress) ? data.progress : undefined;
  if (!progress) return {};

  let plan: string[] | undefined;
  if (Array.isArray(progress.plan)) {
    const items = progress.plan.map(nonEmptyString).filter((item): item is string => item !== undefined);
    if (items.length > 0) plan = items;
  }
  const cursor = isRecord(progress.cursor) ? progress.cursor : undefined;
  const next = nonEmptyString(cursor?.next);
  return { plan, next };
}

function removeTrackedStep(
  steps: TaskStep[],
  stepByCallId: Map<string, TaskStep>,
  tool: string,
  callId: string | undefined,
): void {
  const existing = callId ? stepByCallId.get(callId) : undefined;
  if (existing) {
    const existingIndex = steps.indexOf(existing);
    if (existingIndex >= 0) steps.splice(existingIndex, 1);
    if (callId) stepByCallId.delete(callId);
    return;
  }
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const candidate = steps[i];
    if (candidate && candidate.tool === tool && candidate.status === "running") {
      steps.splice(i, 1);
      return;
    }
  }
}

export function parseTaskEvents(events: readonly Lusor.SessionEvent[], secret = ""): TaskTimeline {
  let prompt: string | undefined;
  let promptFromExecuting = false;
  let deviceId: string | undefined;
  let plan: string[] = [];
  let activeNext: string | undefined;
  let doneResult: DoneResult | undefined;

  const steps: TaskStep[] = [];
  const stepByCallId = new Map<string, TaskStep>();
  const hiddenCallIds = new Set<string>();

  for (const event of events) {
    const data = isRecord(event.data) ? event.data : undefined;
    if (!data) continue;

    if (!deviceId) {
      const candidate = data.device_id ?? data.deviceId;
      if (isSafeId(candidate)) deviceId = candidate;
    }

    if (event.type === "session_executing") {
      const executingPrompt = nonEmptyString(data.prompt);
      if (executingPrompt) {
        prompt = executingPrompt;
        promptFromExecuting = true;
      }
    } else if (event.type === "session_created" && !promptFromExecuting) {
      const createdPrompt = nonEmptyString(data.prompt) ?? nonEmptyString(data.goal);
      if (createdPrompt) prompt = createdPrompt;
    }

    const progress = extractProgress(data);
    if (progress.plan) plan = progress.plan;
    if (progress.next) activeNext = progress.next;

    if (event.type === "action_started") {
      const tool = nonEmptyString(data.tool);
      if (!tool) continue;
      const callId = nonEmptyString(data.call_id);
      if (isInternalSkillRead(tool, data.args)) {
        if (callId) hiddenCallIds.add(callId);
        continue;
      }
      const step: TaskStep = {
        index: steps.length + 1,
        tool,
        label: formatActionLabel(tool, data.args, secret),
        status: "running",
      };
      steps.push(step);
      if (callId) stepByCallId.set(callId, step);
    } else if (event.type === "action_completed") {
      const tool = nonEmptyString(data.tool);
      if (!tool) continue;
      const callId = nonEmptyString(data.call_id);
      if (callId && hiddenCallIds.has(callId)) continue;
      const isError = data.is_error === true;
      const rawResult = nonEmptyString(data.result);

      if (isInternalSkillRead(tool, data.args, rawResult)) {
        if (callId) hiddenCallIds.add(callId);
        removeTrackedStep(steps, stepByCallId, tool, callId);
        continue;
      }

      if (tool === "done" && isRejectedDoneCompletion(data, rawResult)) {
        removeTrackedStep(steps, stepByCallId, tool, callId);
        continue;
      }

      const preview = tool !== "done" && rawResult ? collapseLine(redact(rawResult, secret), 110) : undefined;

      let step = callId ? stepByCallId.get(callId) : undefined;
      if (!step) {
        for (let i = steps.length - 1; i >= 0; i -= 1) {
          const candidate = steps[i];
          if (candidate && candidate.tool === tool && candidate.status === "running") {
            step = candidate;
            break;
          }
        }
      }
      if (step) {
        step.status = isError ? "error" : "done";
        if (preview) step.preview = preview;
      } else {
        steps.push({
          index: steps.length + 1,
          tool,
          label: formatActionLabel(tool, data.args, secret),
          status: isError ? "error" : "done",
          preview,
        });
      }

      if (tool === "done") {
        const parsed = extractDoneResult(data.result_data, secret) ?? extractDoneResult(data.args, secret);
        if (parsed) doneResult = parsed;
      }
    } else if (event.type === "done") {
      const parsed = extractDoneResult(data, secret);
      if (parsed) doneResult = parsed;
    }
  }

  const promptContainsKey = Boolean(secret && prompt && prompt.includes(secret));

  return {
    prompt: prompt ? redact(prompt, secret) : undefined,
    promptContainsKey,
    deviceId,
    plan: plan.map((item) => redact(item, secret)),
    activeNext: activeNext ? redact(activeNext, secret) : undefined,
    steps: dedupeFinishSteps(steps),
    doneResult,
  };
}

export function fencedText(value: unknown, empty: string, secret = ""): string {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  if (value == null || !text?.trim()) return empty;
  const safe = redact(text, secret);
  let length = 3;
  for (const run of safe.matchAll(/`+/g)) length = Math.max(length, run[0].length + 1);
  const fence = "`".repeat(length);
  return `${fence}\n${safe}\n${fence}`;
}

function ownRowValue(row: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(row, key) ? row[key] : undefined;
}

function plainCellValue(value: unknown, secret: string): string {
  if (value == null) return "";
  if (typeof value === "string") return redact(value, secret).replace(/\s+/g, " ").trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const serialized = JSON.stringify(value);
  return serialized ? redact(serialized, secret).replace(/\s+/g, " ").trim() : "";
}

function cellValue(value: unknown, secret: string): string {
  const plain = plainCellValue(value, secret);
  return plain ? escapeTableCell(plain) : "";
}

function hasNonEmptyValue(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function isValidDoneColumn(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (!nonEmptyString(value.key)) return false;
  for (const [key, entry] of Object.entries(value)) {
    if (key === "key") continue;
    if (key === "label") {
      if (hasNonEmptyValue(entry) && !nonEmptyString(entry)) return false;
      continue;
    }
    if (hasNonEmptyValue(entry)) return false;
  }
  return true;
}

function extractLosslessTaskDoneResult(value: unknown, secret = ""): DoneResult | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value);
  if (entries.length === 0) return undefined;

  const parsed = extractDoneResult(value, secret);
  if (!parsed) return undefined;
  const hasRows = Boolean(parsed.rows && parsed.rows.length > 0);
  const usesColumns = Array.isArray(value.columns) && value.columns.length > 0;

  for (const [key, entry] of entries) {
    if (!hasNonEmptyValue(entry)) continue;
    switch (key) {
      case "summary":
        if (!nonEmptyString(entry)) return undefined;
        break;
      case "rows":
        if (!Array.isArray(entry) || !entry.every(isRecord)) return undefined;
        break;
      case "columns":
        if (!hasRows || !Array.isArray(entry) || !entry.every(isValidDoneColumn)) return undefined;
        break;
      case "schema":
        if (
          !hasRows ||
          usesColumns ||
          !Array.isArray(entry) ||
          !entry.every((item) => nonEmptyString(item) !== undefined)
        ) {
          return undefined;
        }
        break;
      default:
        return undefined;
    }
  }

  return parsed;
}

function resolveColumns(
  rows: Record<string, unknown>[],
  columns: DoneColumn[] | undefined,
  secret: string,
): DoneColumn[] {
  const resolved: DoneColumn[] = [];
  const seen = new Set<string>();
  if (columns) {
    for (const col of columns) {
      if (seen.has(col.key)) continue;
      seen.add(col.key);
      resolved.push({ key: col.key, label: redact(col.label, secret) });
    }
  }
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (seen.has(key)) continue;
      seen.add(key);
      resolved.push({ key, label: humanizeKey(redact(key, secret)) });
    }
  }
  return resolved;
}

function fitsCompactTable(rows: Record<string, unknown>[], columns: DoneColumn[], secret: string): boolean {
  if (columns.length > MAX_COMPACT_TABLE_COLUMNS) return false;
  for (const col of columns) {
    if (redact(col.label, secret).trim().length > MAX_COMPACT_CELL_LENGTH) return false;
  }
  for (const row of rows) {
    let rowWidth = 0;
    for (const col of columns) {
      const text = plainCellValue(ownRowValue(row, col.key), secret);
      if (text.length > MAX_COMPACT_CELL_LENGTH) return false;
      rowWidth += text.length;
    }
    if (rowWidth > MAX_COMPACT_ROW_LENGTH) return false;
  }
  return true;
}

function formatRowsAsCards(rows: Record<string, unknown>[], columns: DoneColumn[], secret: string): string {
  const cards: string[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    const lines: string[] = [];
    for (const col of columns) {
      const value = cellValue(ownRowValue(row, col.key), secret);
      if (!value) continue;
      const label = escapeMarkdownInline(redact(col.label, secret).trim());
      lines.push(`- **${label}:** ${value}`);
    }
    if (lines.length === 0) continue;
    if (rows.length > 1) {
      cards.push(`#### Item ${i + 1}\n\n${lines.join("\n")}`);
    } else {
      cards.push(lines.join("\n"));
    }
  }
  return cards.join("\n\n");
}

function formatRowsMarkdown(
  rows: Record<string, unknown>[],
  columns: DoneColumn[] | undefined,
  secret: string,
): string {
  const resolvedColumns = resolveColumns(rows, columns, secret);

  if (resolvedColumns.length === 0) return "";
  if (resolvedColumns.length === 1) {
    const col = resolvedColumns[0];
    if (!col) return "";
    return rows
      .map((row) => `- ${cellValue(ownRowValue(row, col.key), secret)}`)
      .filter((line) => line !== "- ")
      .join("\n");
  }

  if (!fitsCompactTable(rows, resolvedColumns, secret)) {
    return formatRowsAsCards(rows, resolvedColumns, secret);
  }

  const header = `| ${resolvedColumns.map((col) => escapeTableCell(redact(col.label, secret))).join(" | ")} |`;
  const divider = `| ${resolvedColumns.map(() => "---").join(" | ")} |`;
  const body = rows.map(
    (row) => `| ${resolvedColumns.map((col) => cellValue(ownRowValue(row, col.key), secret)).join(" | ")} |`,
  );
  return [header, divider, ...body].join("\n");
}

export function formatDoneResult(doneResult: DoneResult, secret = ""): string {
  const sections: string[] = [];
  if (doneResult.summary) {
    const safeSummary = escapeMarkdownBlock(doneResult.summary, secret);
    if (safeSummary) sections.push(safeSummary);
  }
  if (doneResult.rows && doneResult.rows.length > 0) {
    const formattedRows = formatRowsMarkdown(doneResult.rows, doneResult.columns, secret);
    if (formattedRows) sections.push(formattedRows);
  }
  return sections.join("\n\n");
}

function mergePureDoneResults(
  doneResult: DoneResult | undefined,
  taskDoneResult: DoneResult,
  secret: string,
): { summaries: string[]; rows?: Record<string, unknown>[]; columns?: DoneColumn[] } {
  const summaries: string[] = [];
  const addSummary = (raw: string | undefined) => {
    if (!raw) return;
    const safe = redact(raw, secret).trim();
    if (safe && !summaries.includes(safe)) summaries.push(safe);
  };
  addSummary(doneResult?.summary);
  addSummary(taskDoneResult.summary);
  const rows = taskDoneResult.rows ?? doneResult?.rows;
  const columns = taskDoneResult.rows ? (taskDoneResult.columns ?? doneResult?.columns) : doneResult?.columns;
  return { summaries, rows, columns };
}

export function formatMarkdownResult(taskData: unknown, doneResult: DoneResult | undefined, secret = ""): string {
  const taskDoneResult = extractLosslessTaskDoneResult(taskData, secret);
  if (taskDoneResult) {
    const merged = mergePureDoneResults(doneResult, taskDoneResult, secret);
    const sections: string[] = merged.summaries.map((summary) => escapeMarkdownBlock(summary, secret)).filter(Boolean);
    if (merged.rows && merged.rows.length > 0) {
      const formattedRows = formatRowsMarkdown(merged.rows, merged.columns, secret);
      if (formattedRows) sections.push(formattedRows);
    }
    if (sections.length > 0) return sections.join("\n\n");
  }

  const sections: string[] = [];
  if (doneResult) {
    const rendered = formatDoneResult(doneResult, secret);
    if (rendered) sections.push(rendered);
  }

  const doneSummaryOnly =
    doneResult?.summary && (!doneResult.rows || doneResult.rows.length === 0)
      ? redact(doneResult.summary, secret).trim()
      : undefined;

  if (Array.isArray(taskData) && taskData.length > 0 && taskData.every(isRecord)) {
    const formattedRows = formatRowsMarkdown(taskData, undefined, secret);
    if (formattedRows) sections.push(formattedRows);
  } else if (typeof taskData === "string" && taskData.trim()) {
    const plainTaskText = redact(taskData.trim(), secret);
    if (plainTaskText && plainTaskText !== doneSummaryOnly) {
      const safeText = escapeMarkdownBlock(taskData, secret);
      if (safeText) sections.push(safeText);
    }
  } else if (taskData != null) {
    const fenced = fencedText(taskData, "", secret);
    if (fenced) sections.push(fenced);
  }

  return sections.length > 0 ? sections.join("\n\n") : "The task finished without returning a result.";
}

function formatRowsPlainText(
  rows: Record<string, unknown>[],
  columns: DoneColumn[] | undefined,
  secret: string,
): string {
  const resolvedColumns = resolveColumns(rows, columns, secret);
  if (resolvedColumns.length === 0) return "";
  const blocks: string[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;
    const lines: string[] = [];
    for (const col of resolvedColumns) {
      const value = plainCellValue(ownRowValue(row, col.key), secret);
      if (!value) continue;
      lines.push(`${redact(col.label, secret).trim()}: ${value}`);
    }
    if (lines.length === 0) continue;
    blocks.push(rows.length > 1 ? `Item ${i + 1}\n${lines.join("\n")}` : lines.join("\n"));
  }
  return blocks.join("\n\n");
}

function formatTaskDataPlainText(taskData: unknown, secret: string): string {
  if (Array.isArray(taskData) && taskData.length > 0 && taskData.every(isRecord)) {
    const rowsText = formatRowsPlainText(taskData, undefined, secret);
    if (rowsText) return rowsText;
  }

  if (typeof taskData === "string" && taskData.trim()) {
    return redact(taskData.trim(), secret);
  }

  if (taskData != null) {
    const json = JSON.stringify(taskData, null, 2);
    if (json?.trim()) return redact(json, secret);
  }

  return "";
}

export function formatPlainResult(taskData: unknown, doneResult: DoneResult | undefined, secret = ""): string {
  const taskDoneResult = extractLosslessTaskDoneResult(taskData, secret);
  if (taskDoneResult) {
    const merged = mergePureDoneResults(doneResult, taskDoneResult, secret);
    const sections = [...merged.summaries];
    if (merged.rows && merged.rows.length > 0) {
      const rowsText = formatRowsPlainText(merged.rows, merged.columns, secret);
      if (rowsText) sections.push(rowsText);
    }
    if (sections.length > 0) return sections.join("\n\n");
  }

  const doneSections: string[] = [];
  if (doneResult) {
    if (doneResult.summary) {
      const safeSummary = redact(doneResult.summary, secret).trim();
      if (safeSummary) doneSections.push(safeSummary);
    }
    if (doneResult.rows && doneResult.rows.length > 0) {
      const rowsText = formatRowsPlainText(doneResult.rows, doneResult.columns, secret);
      if (rowsText) doneSections.push(rowsText);
    }
  }

  const dataText = formatTaskDataPlainText(taskData, secret);
  if (doneSections.length > 0 && dataText) {
    if (doneSections.length === 1 && doneSections[0] === dataText) {
      return doneSections[0];
    }
    return [...doneSections, dataText].join("\n\n");
  }
  if (dataText) return dataText;
  if (doneSections.length > 0) return doneSections.join("\n\n");

  return "";
}

export function formatTaskOutputForClipboard(input: {
  task?: Lusor.AgentTaskStatus;
  errorMessage?: string;
  timeline: TaskTimeline;
  secret?: string;
}): string {
  const secret = input.secret ?? "";
  const { task, errorMessage, timeline } = input;

  if (task !== undefined) {
    switch (task.status) {
      case "completed":
        return (
          formatPlainResult(task.data, timeline.doneResult, secret) || "The task finished without returning a result."
        );
      case "failed": {
        if (typeof task.error === "string" && task.error.trim()) {
          return redact(task.error.trim(), secret);
        }
        if (task.error != null) {
          return redact(JSON.stringify(task.error, null, 2), secret);
        }
        return "The task failed without returning a reason.";
      }
      case "cancelled":
        return "The task stopped before it finished.";
      case "processing":
      case "awaiting_human": {
        const parts: string[] = [`Status: ${taskTitles[task.status]}`];
        if (timeline.prompt) parts.push(`Task: ${redact(timeline.prompt, secret)}`);
        if (timeline.activeNext) parts.push(`Next: ${redact(timeline.activeNext, secret)}`);
        if (timeline.steps.length > 0) {
          const stepLines = timeline.steps.map(
            (step) =>
              `${step.index}. ${redact(step.label, secret)}${step.preview ? `: ${redact(step.preview, secret)}` : ""}`,
          );
          parts.push(`Steps:\n${stepLines.join("\n")}`);
        }
        return parts.join("\n\n");
      }
      default: {
        const _exhaustive: never = task.status;
        return _exhaustive;
      }
    }
  }

  if (errorMessage !== undefined) {
    return redact(errorMessage, secret);
  }

  return "";
}

export type ReplayTarget = {
  key: string;
  eventId: string;
  screenshotId?: string;
  commandIds: string[];
};

export type ReplayPollState = {
  frameUrl?: string;
  fulfilledTargetKey?: string;
  pending: boolean;
};

function eventCommandIds(data: Record<string, unknown> | undefined, eventType: string): string[] {
  if (!data) return [];
  const ids: string[] = [];
  const add = (value: unknown) => {
    const parsed = nonEmptyString(value);
    if (parsed && !ids.includes(parsed)) ids.push(parsed);
  };
  add(data.screenshot_command_id);
  add(data.command_id);
  add(data.commandId);
  if ((eventType === "action_started" || eventType === "action_completed") && data.tool !== "done") {
    add(data.call_id);
  }
  return ids;
}

export function latestReplayTarget(events: readonly Lusor.SessionEvent[]): ReplayTarget | undefined {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event) continue;
    const data = isRecord(event.data) ? event.data : undefined;
    const commandIds = eventCommandIds(data, event.type);

    if (typeof event.screenshotId === "string" && event.screenshotId.length > 0) {
      return {
        key: `${event.id}:id:${event.screenshotId}`,
        eventId: event.id,
        screenshotId: event.screenshotId,
        commandIds,
      };
    }

    if (
      event.type === "action_completed" &&
      data &&
      isRecord(data.details) &&
      Array.isArray(data.details.screenshots)
    ) {
      for (let j = data.details.screenshots.length - 1; j >= 0; j -= 1) {
        const shotId = nonEmptyString(data.details.screenshots[j]);
        if (shotId) {
          return {
            key: `${event.id}:id:${shotId}`,
            eventId: event.id,
            screenshotId: shotId,
            commandIds,
          };
        }
      }
    }

    if (commandIds.length > 0) {
      return {
        key: `${event.id}:cmd:${commandIds[0]}`,
        eventId: event.id,
        commandIds,
      };
    }
  }
  return undefined;
}

export function latestScreenshotEventId(events: readonly Lusor.SessionEvent[]): string | undefined {
  return latestReplayTarget(events)?.key;
}

export function latestReplayFrameUrl(replay: Lusor.SessionReplayResponse | undefined): string | undefined {
  if (!replay || !Array.isArray(replay.data) || replay.data.length === 0) return undefined;
  for (let i = replay.data.length - 1; i >= 0; i -= 1) {
    const frame = replay.data[i];
    if (frame && isValidHttpsUrl(frame.frame_url)) {
      return frame.frame_url;
    }
  }
  return undefined;
}

export function isReplayTargetFulfilled(
  replay: Lusor.SessionReplayResponse | undefined,
  target: ReplayTarget | undefined,
): boolean {
  if (!target) return true;
  if (!replay || !Array.isArray(replay.data) || replay.data.length === 0) return false;

  for (let i = replay.data.length - 1; i >= 0; i -= 1) {
    const frame = replay.data[i];
    if (!frame || !isValidHttpsUrl(frame.frame_url)) continue;
    if (target.screenshotId && frame.event?.screenshotId === target.screenshotId) {
      return true;
    }
    if (frame.event?.id === target.eventId) {
      return true;
    }
    if (target.commandIds.length > 0 && isRecord(frame.event?.data)) {
      const frameCommandIds = eventCommandIds(frame.event.data, frame.event.type ?? "action_completed");
      if (target.commandIds.some((id) => frameCommandIds.includes(id))) {
        return true;
      }
    }
  }
  return false;
}

export function isReplayFramePending(params: {
  target: ReplayTarget | undefined;
  fulfilledTargetKey: string | undefined;
  lastReadFailed: boolean;
}): boolean {
  const { target, fulfilledTargetKey, lastReadFailed } = params;
  if (!target) return false;
  if (lastReadFailed) return true;
  return fulfilledTargetKey !== target.key;
}

export function resolveReplayPollState(params: {
  replay?: Lusor.SessionReplayResponse;
  target: ReplayTarget | undefined;
  previousFrameUrl: string | undefined;
  failed?: boolean;
}): ReplayPollState {
  const { replay, target, previousFrameUrl, failed = false } = params;
  if (failed) {
    return {
      frameUrl: previousFrameUrl,
      fulfilledTargetKey: undefined,
      pending: target !== undefined,
    };
  }
  const nextUrl = latestReplayFrameUrl(replay);
  const frameUrl = nextUrl ?? previousFrameUrl;
  const fulfilled = isReplayTargetFulfilled(replay, target);
  const fulfilledTargetKey = target && fulfilled ? target.key : undefined;
  return {
    frameUrl,
    fulfilledTargetKey,
    pending: isReplayFramePending({ target, fulfilledTargetKey, lastReadFailed: false }),
  };
}

export function withRaycastHeight(url: string, height: number): string {
  const separator = url.includes("?") ? "&" : "?";
  const safeUrl = url.replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `${safeUrl}${separator}raycast-height=${height}`;
}

export function renderTaskMarkdown(input: {
  task?: Lusor.AgentTaskStatus;
  errorMessage?: string;
  timeline: TaskTimeline;
  replayFrameUrl?: string;
  stopWarning?: string;
  secret?: string;
}): string {
  const secret = input.secret ?? "";
  const { task, errorMessage, timeline, replayFrameUrl, stopWarning } = input;
  const sections: string[] = [];

  if (timeline.prompt) {
    sections.push(`## ${escapeMarkdownInline(collapseLine(redact(timeline.prompt, secret), 140))}`);
  } else if (task !== undefined) {
    sections.push(`## ${taskTitles[task.status]}`);
  } else if (errorMessage !== undefined) {
    sections.push("## Couldn't read the task");
  } else {
    sections.push("Checking task...");
  }

  if (task !== undefined) {
    const stepSummary =
      timeline.steps.length > 0 ? ` · ${timeline.steps.length} ${timeline.steps.length === 1 ? "step" : "steps"}` : "";
    sections.push(`**Status:** ${taskTitles[task.status]}${stepSummary}`);

    switch (task.status) {
      case "processing":
        if (timeline.activeNext) {
          sections.push(`**Next:** ${escapeMarkdownInline(collapseLine(redact(timeline.activeNext, secret), 200))}`);
        } else {
          sections.push(
            "This view refreshes automatically. Close Raycast and choose Last Task or Recent tasks to check again.",
          );
        }
        break;
      case "awaiting_human":
        sections.push("Open the task in Lusor to see what it needs. Don't enter passwords in Raycast.");
        break;
      case "completed":
        sections.push(`### Result\n\n${formatMarkdownResult(task.data, timeline.doneResult, secret)}`);
        break;
      case "failed":
        sections.push(
          `### Error\n\n${fencedText(task.error, "Lusor didn't return a reason. Open the task in Lusor for details.", secret)}`,
        );
        break;
      case "cancelled":
        sections.push("The task stopped before it finished.");
        break;
      default: {
        const _exhaustive: never = task.status;
        void _exhaustive;
      }
    }
  } else if (errorMessage !== undefined) {
    sections.push(escapeMarkdownBlock(errorMessage, secret));
  }

  if (isValidHttpsUrl(replayFrameUrl)) {
    sections.push(`### Latest Screen\n\n![Phone screen](${withRaycastHeight(replayFrameUrl, 360)})`);
  }

  if (timeline.plan.length > 0) {
    const planLines = timeline.plan
      .map((item) => `- ${escapeMarkdownInline(collapseLine(redact(item, secret), 180))}`)
      .join("\n");
    sections.push(`### Plan\n\n${planLines}`);
  }

  if (timeline.steps.length > 0) {
    const stepLines = timeline.steps
      .map((step) => {
        const statusTag = step.status === "running" ? " (running)" : step.status === "error" ? " (error)" : "";
        const preview = step.preview ? `: ${escapeMarkdownInline(redact(step.preview, secret))}` : "";
        return `${step.index}. **${escapeMarkdownInline(redact(step.label, secret))}**${statusTag}${preview}`;
      })
      .join("\n");
    sections.push(`### Steps\n\n${stepLines}`);
  }

  if (stopWarning && (!task || isActiveTaskStatus(task.status))) {
    sections.push(`> **Stop not confirmed:** ${escapeMarkdownInline(collapseLine(redact(stopWarning, secret), 300))}`);
  }

  return sections.join("\n\n");
}
