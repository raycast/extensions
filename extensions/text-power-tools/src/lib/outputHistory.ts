import { CommandDefinition } from "./types";

export const MAX_OUTPUT_HISTORY_ITEMS = 25;
export const MAX_HISTORY_FIELD_BYTES = 50 * 1024;
export const SENSITIVE_HISTORY_SKIP_IDS: ReadonlySet<string> = new Set([
  "textPowerTools.jwt",
  "textPowerTools.generateRandomString",
  "textPowerTools.redactObfuscate",
]);

export function isSensitiveRun(commandId: string, steps: readonly string[] = [], extra: readonly string[] = []) {
  const protectedId = (id: string) => SENSITIVE_HISTORY_SKIP_IDS.has(id) || extra.includes(id);
  return protectedId(commandId) || steps.some(protectedId);
}

export interface OutputHistoryEntry {
  id: string;
  commandId: string;
  commandTitle: string;
  timestamp: number;
  output: string;
  input?: string;
  params?: Record<string, string>;
  isPipeline?: boolean;
  stepCount?: number;
  message?: string;
}

export interface BuildOutputHistoryEntryArgs {
  commandId: string;
  commandTitle: string;
  kind: CommandDefinition["kind"];
  output: string;
  input?: string;
  params?: Record<string, string>;
  sideEffectOnly?: boolean;
  isPipeline?: boolean;
  stepCount?: number;
  message?: string;
  stepIds?: readonly string[];
  sensitiveIds?: readonly string[];
  nowMs?: number;
  id?: string;
}

export type OutputHistoryStatus =
  "saved_both" | "saved_output_only" | "private" | "disabled" | "output_too_large" | "not_recordable";

export interface EvaluateOutputHistoryArgs extends BuildOutputHistoryEntryArgs {
  enabled?: boolean;
}

export type OutputHistoryEvaluation =
  | {
      status: "saved_both" | "saved_output_only";
      entry: OutputHistoryEntry;
      inputOmittedReason?: "generator" | "input_too_large" | "missing_input";
    }
  | {
      status: "private" | "disabled" | "output_too_large" | "not_recordable";
      entry: null;
    };

function byteLengthUtf8(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function generateEntryId(nowMs: number): string {
  return `hist.${nowMs.toString(36)}.${Math.random().toString(36).slice(2, 8)}`;
}

export function evaluateOutputHistoryEntry(args: EvaluateOutputHistoryArgs): OutputHistoryEvaluation {
  if (args.sideEffectOnly) {
    return { status: "not_recordable", entry: null };
  }
  if (args.kind === "clearHistory" || args.kind === "setSlot" || args.kind === "pasteSlot") {
    return { status: "not_recordable", entry: null };
  }
  if (isSensitiveRun(args.commandId, args.stepIds, args.sensitiveIds)) {
    return { status: "private", entry: null };
  }
  if (args.enabled === false) {
    return { status: "disabled", entry: null };
  }
  if (byteLengthUtf8(args.output) > MAX_HISTORY_FIELD_BYTES) {
    return { status: "output_too_large", entry: null };
  }

  const nowMs = args.nowMs ?? Date.now();
  const entry: OutputHistoryEntry = {
    id: args.id ?? generateEntryId(nowMs),
    commandId: args.commandId,
    commandTitle: args.commandTitle,
    timestamp: nowMs,
    output: args.output,
  };

  let status: "saved_both" | "saved_output_only" = "saved_output_only";
  let inputOmittedReason: "generator" | "input_too_large" | "missing_input" | undefined;

  if (args.kind === "generate") {
    inputOmittedReason = "generator";
  } else if (args.input === undefined) {
    inputOmittedReason = "missing_input";
  } else if (byteLengthUtf8(args.input) > MAX_HISTORY_FIELD_BYTES) {
    inputOmittedReason = "input_too_large";
  } else {
    entry.input = args.input;
    status = "saved_both";
  }

  if (args.params && Object.keys(args.params).length > 0) {
    entry.params = { ...args.params };
  }
  if (args.isPipeline) {
    entry.isPipeline = true;
  }
  if (args.stepCount !== undefined) {
    entry.stepCount = args.stepCount;
  }
  if (args.message) {
    entry.message = args.message;
  }

  return inputOmittedReason ? { status, entry, inputOmittedReason } : { status, entry };
}

export function buildOutputHistoryEntry(args: BuildOutputHistoryEntryArgs): OutputHistoryEntry | null {
  return evaluateOutputHistoryEntry(args).entry;
}

export function prependOutputHistory(
  existing: readonly OutputHistoryEntry[],
  entry: OutputHistoryEntry,
  limit = MAX_OUTPUT_HISTORY_ITEMS,
): OutputHistoryEntry[] {
  if (limit <= 0) {
    return [];
  }
  const first = existing[0];
  if (first && first.commandId === entry.commandId && first.output === entry.output && first.input === entry.input) {
    return [entry, ...existing.slice(1)].slice(0, limit);
  }
  return [entry, ...existing].slice(0, limit);
}

function isValidStringMap(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((v) => typeof v === "string");
}

function isValidOutputHistoryEntry(value: unknown): value is OutputHistoryEntry {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (typeof c.id !== "string" || !c.id) {
    return false;
  }
  if (typeof c.commandId !== "string" || !c.commandId) {
    return false;
  }
  if (typeof c.commandTitle !== "string" || !c.commandTitle) {
    return false;
  }
  if (typeof c.timestamp !== "number" || !Number.isFinite(c.timestamp)) {
    return false;
  }
  if (typeof c.output !== "string") {
    return false;
  }
  if (c.input !== undefined && typeof c.input !== "string") {
    return false;
  }
  if (c.params !== undefined && !isValidStringMap(c.params)) {
    return false;
  }
  if (c.isPipeline !== undefined && typeof c.isPipeline !== "boolean") {
    return false;
  }
  if (c.stepCount !== undefined && (typeof c.stepCount !== "number" || !Number.isFinite(c.stepCount))) {
    return false;
  }
  if (c.message !== undefined && typeof c.message !== "string") {
    return false;
  }
  return true;
}

export function parseOutputHistory(raw: string | undefined, limit = MAX_OUTPUT_HISTORY_ITEMS): OutputHistoryEntry[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidOutputHistoryEntry).slice(0, limit);
  } catch {
    return [];
  }
}

export function formatRelativeTimestamp(timestamp: number, nowMs = Date.now()): string {
  const diffMs = Math.max(0, nowMs - timestamp);
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) {
    return "Just now";
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  if (hours < 48) {
    return "Yesterday";
  }
  return new Date(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export type OutputHistorySearchScope = "all" | "input" | "output";

export interface OutputHistorySearchMatch {
  entry: OutputHistoryEntry;
  matchedIn: Array<"title" | "commandId" | "input" | "output">;
  snippet?: string;
}

function buildSearchSnippet(text: string, lowerQuery: string): string {
  const idx = text.toLowerCase().indexOf(lowerQuery);
  if (idx === -1) {
    return "";
  }
  const before = Math.max(0, idx - 32);
  const after = Math.min(text.length, idx + lowerQuery.length + 56);
  const slice = text.slice(before, after).replace(/\r?\n/g, "↵");
  return `${before > 0 ? "…" : ""}${slice}${after < text.length ? "…" : ""}`;
}

export function searchOutputHistory(
  entries: readonly OutputHistoryEntry[],
  query: string,
  scope: OutputHistorySearchScope = "all",
): OutputHistorySearchMatch[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return entries.map((entry) => ({ entry, matchedIn: [] }));
  }
  const lowerQuery = trimmed.toLowerCase();
  const matches: OutputHistorySearchMatch[] = [];

  for (const entry of entries) {
    const matchedIn: Array<"title" | "commandId" | "input" | "output"> = [];
    let snippet: string | undefined;

    if (scope === "all") {
      if (entry.commandTitle.toLowerCase().includes(lowerQuery)) {
        matchedIn.push("title");
      }
      if (entry.commandId.toLowerCase().includes(lowerQuery)) {
        matchedIn.push("commandId");
      }
    }

    if ((scope === "all" || scope === "output") && entry.output.toLowerCase().includes(lowerQuery)) {
      matchedIn.push("output");
      snippet = buildSearchSnippet(entry.output, lowerQuery);
    }

    if (
      (scope === "all" || scope === "input") &&
      entry.input !== undefined &&
      entry.input.toLowerCase().includes(lowerQuery)
    ) {
      matchedIn.push("input");
      if (!snippet) {
        snippet = buildSearchSnippet(entry.input, lowerQuery);
      }
    }

    if (matchedIn.length > 0) {
      matches.push(snippet ? { entry, matchedIn, snippet } : { entry, matchedIn });
    }
  }

  return matches;
}

export interface OutputHistoryRetentionPolicy {
  maxItems: number;
  maxAgeDays: number;
}

export const MAX_OUTPUT_HISTORY_RETENTION_ITEMS = 1000;

export const DEFAULT_OUTPUT_HISTORY_RETENTION: OutputHistoryRetentionPolicy = {
  maxItems: MAX_OUTPUT_HISTORY_ITEMS,
  maxAgeDays: 0,
};

export interface OutputHistoryRetentionPreview {
  policy: OutputHistoryRetentionPolicy;
  kept: OutputHistoryEntry[];
  removed: OutputHistoryEntry[];
  removedCount: number;
  removedByAge: number;
  removedByCount: number;
}

export function validateOutputHistoryRetentionPolicy(
  policy: OutputHistoryRetentionPolicy,
): OutputHistoryRetentionPolicy {
  if (
    !Number.isInteger(policy.maxItems) ||
    policy.maxItems < 1 ||
    policy.maxItems > MAX_OUTPUT_HISTORY_RETENTION_ITEMS
  ) {
    throw new Error(`Max Items must be an integer between 1 and ${MAX_OUTPUT_HISTORY_RETENTION_ITEMS}.`);
  }
  if (!Number.isFinite(policy.maxAgeDays) || policy.maxAgeDays < 0) {
    throw new Error("Max Age Days must be a non-negative number.");
  }
  return { maxItems: policy.maxItems, maxAgeDays: policy.maxAgeDays };
}

export function previewOutputHistoryRetention(
  entries: readonly OutputHistoryEntry[],
  policy: OutputHistoryRetentionPolicy,
  nowMs = Date.now(),
): OutputHistoryRetentionPreview {
  const valid = validateOutputHistoryRetentionPolicy(policy);
  const cutoffMs = valid.maxAgeDays > 0 ? nowMs - valid.maxAgeDays * 86_400_000 : undefined;

  const afterAge: OutputHistoryEntry[] = [];
  const removed: OutputHistoryEntry[] = [];
  let removedByAge = 0;

  for (const entry of entries) {
    if (cutoffMs !== undefined && entry.timestamp < cutoffMs) {
      removed.push(entry);
      removedByAge += 1;
    } else {
      afterAge.push(entry);
    }
  }

  const kept = afterAge.slice(0, valid.maxItems);
  const overflow = afterAge.slice(valid.maxItems);
  const removedByCount = overflow.length;
  removed.push(...overflow);

  return {
    policy: valid,
    kept,
    removed,
    removedCount: removed.length,
    removedByAge,
    removedByCount,
  };
}
