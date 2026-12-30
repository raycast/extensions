import { LocalStorage } from "@raycast/api";
import {
  DEFAULT_OUTPUT_HISTORY_RETENTION,
  OutputHistoryEntry,
  OutputHistoryRetentionPolicy,
  SENSITIVE_HISTORY_SKIP_IDS,
  parseOutputHistory,
  prependOutputHistory,
  previewOutputHistoryRetention,
  validateOutputHistoryRetentionPolicy,
} from "../lib/outputHistory";
import { PipelineDefinition, PipelineStep, savedStep } from "../lib/pipelines";
import {
  CreateToolPresetOptions,
  DuplicateToolPresetOptions,
  TOOL_PRESETS_KEY,
  ToolPreset,
  createToolPreset,
  deleteToolPreset,
  duplicateToolPreset,
  getPresetsForCommand,
  parseToolPresets,
  renameToolPreset,
} from "../lib/presets";
import { SLOT_METADATA_KEY, SlotMetadataMap, parseSlotMetadataMap, updateSlotMetadata } from "../lib/slotMeta";
import { SavedCommandParamsMap, filterPersistableParams, parseSavedCommandParamsMap } from "../lib/stickyParams";
import {
  HistoryClearScope,
  HistoryEntry,
  HistoryEntryCategory,
  filterHistoryEntries,
  getHistoryKeyCategory,
  shouldClearHistoryKey,
} from "../lib/transforms/historyFilter";
import { CommandDefinition } from "../lib/types";
import { CommandUsageMap } from "../lib/usage";

const MAX_HISTORY_ITEMS = 20;
const COMMAND_USAGE_KEY = "commandUsage.v1";
const COMMAND_FAVORITES_KEY = "commandFavorites.v1";
const PRIVATE_IDS_KEY = "privateCommandIds.v1";
const BROWSER_LAYOUT_KEY = "browserLayout.v1";

export type BrowserLayoutOverride = "grid" | "list";

export async function getBrowserLayoutOverride(): Promise<BrowserLayoutOverride | null> {
  const raw = await LocalStorage.getItem<string>(BROWSER_LAYOUT_KEY);
  return raw === "grid" || raw === "list" ? raw : null;
}

export async function setBrowserLayoutOverride(layout: BrowserLayoutOverride): Promise<void> {
  await LocalStorage.setItem(BROWSER_LAYOUT_KEY, layout);
}

export class CorruptStorageError extends Error {
  constructor(key: string, cause?: unknown) {
    super(`Stored data for "${key}" is corrupt and was left untouched.`);
    this.name = "CorruptStorageError";
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

function parseStoredJson(key: string, raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new CorruptStorageError(key, err);
  }
}

function requireStoredArray(key: string, value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new CorruptStorageError(key);
  }
  return value;
}

function requireStoredObject(key: string, value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CorruptStorageError(key);
  }
  return value as Record<string, unknown>;
}

async function getStoredArray(key: string): Promise<unknown[] | null> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return null;
  return requireStoredArray(key, parseStoredJson(key, raw));
}

export async function getPrivateIds(): Promise<string[]> {
  const raw = await LocalStorage.getItem<string>(PRIVATE_IDS_KEY);
  if (!raw) return [];
  const ids = parseStoredJson(PRIVATE_IDS_KEY, raw);
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    throw new CorruptStorageError(PRIVATE_IDS_KEY);
  }
  return ids;
}

export async function togglePrivateId(id: string) {
  const ids = await getPrivateIds();
  if (SENSITIVE_HISTORY_SKIP_IDS.has(id)) return ids;
  const next = ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
  await LocalStorage.setItem(PRIVATE_IDS_KEY, JSON.stringify(next));
  return next;
}

const PIPELINES_KEY = "pipelines.v1";
const LAST_PARAMS_KEY = "lastParams.v1";
const LAST_OPERATION_KEY = "lastOperation.v1";
const OUTPUT_HISTORY_KEY = "outputHistory.v1";
const OUTPUT_HISTORY_RETENTION_KEY = "outputHistoryRetention.v1";
export const MIN_SLOT_ID = 1;
export const MAX_SLOT_ID = 5;

export interface LastOperation {
  commandId: string;
  params: Record<string, string>;
  timestamp: number;
}

export interface ClearHistoryOptions {
  scope?: HistoryClearScope;
  olderThanDays?: number;
  now?: number;
}

function getHistoryEntryValue(entry: HistoryEntry): string {
  return typeof entry === "string" ? entry : entry.value;
}

function isValidHistoryEntry(value: unknown): value is HistoryEntry {
  if (typeof value === "string") {
    return true;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const rec = value as { value?: unknown; createdAt?: unknown };
  if (typeof rec.value !== "string") {
    return false;
  }
  if (rec.createdAt !== undefined && typeof rec.createdAt !== "number" && typeof rec.createdAt !== "string") {
    return false;
  }
  return true;
}

async function getRawHistoryEntries(key: string): Promise<HistoryEntry[]> {
  const parsed = await getStoredArray(key);
  return parsed ? parsed.filter(isValidHistoryEntry) : [];
}

export async function getHistory(key: string): Promise<string[]> {
  const entries = await getRawHistoryEntries(key);
  return entries.map(getHistoryEntryValue);
}

export async function pushHistory(key: string, value: string, nowMs = Date.now()): Promise<void> {
  if (!value) {
    return;
  }
  const existing = await getRawHistoryEntries(key);
  const deduped = existing.filter((entry) => getHistoryEntryValue(entry) !== value);
  const next: HistoryEntry[] = [{ value, createdAt: nowMs }, ...deduped].slice(0, MAX_HISTORY_ITEMS);
  await LocalStorage.setItem(key, JSON.stringify(next));
}

export interface ClearHistoryKeyPlan {
  key: string;
  category: HistoryEntryCategory;
  rawSnapshot: string | undefined;
  kept: HistoryEntry[];
  removedCount: number;
}

export interface ClearHistoryPlan {
  scope: HistoryClearScope;
  olderThanDays: number;
  nowMs: number;
  keys: ClearHistoryKeyPlan[];
  counts: {
    filter: number;
    extract: number;
    total: number;
  };
}

export interface ApplyClearHistoryResult {
  status: "cleared" | "conflict" | "partial_failure" | "nothing_to_clear";
  deletedCounts: {
    filter: number;
    extract: number;
    total: number;
  };
  failedKeys: string[];
}

export async function planClearHistory(
  keys: readonly string[],
  options: ClearHistoryOptions = {},
): Promise<ClearHistoryPlan> {
  const scope = options.scope ?? "both";
  const olderThanDays = options.olderThanDays ?? 0;

  if (!Number.isFinite(olderThanDays) || olderThanDays < 0) {
    throw new Error("olderThanDays must be a non-negative number.");
  }

  const nowMs = options.now ?? Date.now();
  const keyPlans: ClearHistoryKeyPlan[] = [];
  const counts = { filter: 0, extract: 0, total: 0 };

  for (const key of keys) {
    if (!shouldClearHistoryKey(key, scope)) {
      continue;
    }
    const category = getHistoryKeyCategory(key);
    if (!category) {
      continue;
    }
    const rawSnapshot = await LocalStorage.getItem<string>(key);
    if (!rawSnapshot) {
      keyPlans.push({ key, category, rawSnapshot, kept: [], removedCount: 0 });
      continue;
    }
    const parsed = requireStoredArray(key, parseStoredJson(key, rawSnapshot));
    const entries = parsed.filter(isValidHistoryEntry);
    const { kept, removed } = filterHistoryEntries(entries, {
      scope,
      entryCategory: category,
      olderThanDays,
      now: nowMs,
    });
    counts[category] += removed.length;
    counts.total += removed.length;
    keyPlans.push({ key, category, rawSnapshot, kept, removedCount: removed.length });
  }

  return { scope, olderThanDays, nowMs, keys: keyPlans, counts };
}

export async function applyClearHistoryPlan(plan: ClearHistoryPlan): Promise<ApplyClearHistoryResult> {
  if (plan.counts.total === 0) {
    return {
      status: "nothing_to_clear",
      deletedCounts: { filter: 0, extract: 0, total: 0 },
      failedKeys: [],
    };
  }

  for (const keyPlan of plan.keys) {
    const currentRaw = await LocalStorage.getItem<string>(keyPlan.key);
    if (currentRaw !== keyPlan.rawSnapshot) {
      return {
        status: "conflict",
        deletedCounts: { filter: 0, extract: 0, total: 0 },
        failedKeys: [],
      };
    }
  }

  const deletedCounts = { filter: 0, extract: 0, total: 0 };
  const failedKeys: string[] = [];

  for (const keyPlan of plan.keys) {
    if (keyPlan.removedCount === 0) {
      continue;
    }
    try {
      if (keyPlan.kept.length === 0) {
        await LocalStorage.removeItem(keyPlan.key);
      } else {
        await LocalStorage.setItem(keyPlan.key, JSON.stringify(keyPlan.kept));
      }
      deletedCounts[keyPlan.category] += keyPlan.removedCount;
      deletedCounts.total += keyPlan.removedCount;
    } catch {
      failedKeys.push(keyPlan.key);
    }
  }

  if (failedKeys.length > 0) {
    return { status: "partial_failure", deletedCounts, failedKeys };
  }

  return { status: "cleared", deletedCounts, failedKeys: [] };
}

export async function clearHistory(keys: readonly string[], options: ClearHistoryOptions = {}): Promise<void> {
  const scope = options.scope ?? "both";
  const olderThanDays = options.olderThanDays;
  const hasAgeLimit = olderThanDays !== undefined && olderThanDays > 0;

  if (olderThanDays !== undefined && (!Number.isFinite(olderThanDays) || olderThanDays < 0)) {
    throw new Error("olderThanDays must be a non-negative number.");
  }

  await Promise.all(
    keys.map(async (k) => {
      if (!shouldClearHistoryKey(k, scope)) {
        return;
      }
      if (!hasAgeLimit) {
        await LocalStorage.removeItem(k);
        return;
      }
      const entries = await getRawHistoryEntries(k);
      if (entries.length === 0) {
        return;
      }
      const entryCategory = getHistoryKeyCategory(k);
      const { kept } = filterHistoryEntries(entries, {
        scope,
        entryCategory,
        olderThanDays,
        now: options.now,
      });
      if (kept.length === 0) {
        await LocalStorage.removeItem(k);
      } else {
        await LocalStorage.setItem(k, JSON.stringify(kept));
      }
    }),
  );
}

export function parseSlotId(raw: string | undefined): number {
  const text = raw?.trim() || String(MIN_SLOT_ID);
  const id = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  if (!Number.isInteger(id) || id < MIN_SLOT_ID || id > MAX_SLOT_ID) {
    throw new Error(`Text Slot must be a number between ${MIN_SLOT_ID} and ${MAX_SLOT_ID}.`);
  }
  return id;
}

function slotKey(slotId: number): string {
  return `textSlot.${slotId}`;
}

export async function getTextSlot(slotId: number): Promise<string> {
  return (await LocalStorage.getItem<string>(slotKey(slotId))) ?? "";
}

export async function getSlotMetadataMap(): Promise<SlotMetadataMap> {
  const raw = await LocalStorage.getItem<string>(SLOT_METADATA_KEY);
  if (!raw) {
    return {};
  }
  requireStoredObject(SLOT_METADATA_KEY, parseStoredJson(SLOT_METADATA_KEY, raw));
  return parseSlotMetadataMap(raw);
}

export async function setTextSlot(slotId: number, content: string, nowMs = Date.now()): Promise<void> {
  const meta = await getSlotMetadataMap();
  const nextMeta = updateSlotMetadata(meta, slotId, { updatedAt: nowMs });
  await LocalStorage.setItem(slotKey(slotId), content);
  await LocalStorage.setItem(SLOT_METADATA_KEY, JSON.stringify(nextMeta));
}

export async function renameTextSlot(slotId: number, name: string): Promise<SlotMetadataMap> {
  const meta = await getSlotMetadataMap();
  const nextMeta = updateSlotMetadata(meta, slotId, { name });
  await LocalStorage.setItem(SLOT_METADATA_KEY, JSON.stringify(nextMeta));
  return nextMeta;
}

export async function getCommandUsage(): Promise<CommandUsageMap> {
  const raw = await LocalStorage.getItem<string>(COMMAND_USAGE_KEY);
  if (!raw) {
    return {};
  }
  const parsed = requireStoredObject(COMMAND_USAGE_KEY, parseStoredJson(COMMAND_USAGE_KEY, raw));
  const result: CommandUsageMap = {};
  for (const [id, entry] of Object.entries(parsed)) {
    if (
      entry &&
      typeof entry === "object" &&
      "count" in entry &&
      "lastUsedAt" in entry &&
      typeof (entry as { count: unknown }).count === "number" &&
      typeof (entry as { lastUsedAt: unknown }).lastUsedAt === "number" &&
      Number.isFinite((entry as { count: number }).count) &&
      Number.isFinite((entry as { lastUsedAt: number }).lastUsedAt) &&
      (entry as { count: number }).count > 0 &&
      (entry as { lastUsedAt: number }).lastUsedAt > 0
    ) {
      result[id] = {
        count: (entry as { count: number }).count,
        lastUsedAt: (entry as { lastUsedAt: number }).lastUsedAt,
      };
    }
  }
  return result;
}

export async function recordCommandUsage(commandId: string, nowMs = Date.now()): Promise<CommandUsageMap> {
  const usage = await getCommandUsage();
  const prev = usage[commandId];
  usage[commandId] = {
    count: (prev?.count ?? 0) + 1,
    lastUsedAt: nowMs,
  };
  await LocalStorage.setItem(COMMAND_USAGE_KEY, JSON.stringify(usage));
  return usage;
}

export async function clearCommandUsage(): Promise<void> {
  await LocalStorage.removeItem(COMMAND_USAGE_KEY);
}

export async function getFavoriteCommands(): Promise<string[]> {
  const parsed = await getStoredArray(COMMAND_FAVORITES_KEY);
  if (!parsed) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of parsed) {
    if (typeof item === "string" && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

export async function toggleFavoriteCommand(commandId: string): Promise<string[]> {
  const favorites = await getFavoriteCommands();
  const next = favorites.includes(commandId) ? favorites.filter((id) => id !== commandId) : [...favorites, commandId];
  await LocalStorage.setItem(COMMAND_FAVORITES_KEY, JSON.stringify(next));
  return next;
}

export type FavoriteMoveDirection = "up" | "down";

export async function setFavoriteOrder(ids: readonly string[]): Promise<string[]> {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const id of ids) {
    if (typeof id === "string" && id.length > 0 && !seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  }
  await LocalStorage.setItem(COMMAND_FAVORITES_KEY, JSON.stringify(next));
  return next;
}

export async function moveFavoriteCommand(commandId: string, direction: FavoriteMoveDirection): Promise<string[]> {
  const favorites = await getFavoriteCommands();
  const index = favorites.indexOf(commandId);
  if (index === -1) {
    return favorites;
  }
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= favorites.length) {
    return favorites;
  }
  const next = [...favorites];
  const tmp = next[index];
  next[index] = next[targetIndex];
  next[targetIndex] = tmp;
  await LocalStorage.setItem(COMMAND_FAVORITES_KEY, JSON.stringify(next));
  return next;
}

export async function clearFavoriteCommands(): Promise<void> {
  await LocalStorage.removeItem(COMMAND_FAVORITES_KEY);
}

function isValidPipelineStep(value: unknown): value is PipelineStep {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const candidate = value as { commandId?: unknown; params?: unknown; enabled?: unknown };
  if (typeof candidate.commandId !== "string" || candidate.commandId.length === 0) {
    return false;
  }
  if (candidate.enabled !== undefined && typeof candidate.enabled !== "boolean") {
    return false;
  }
  if (!candidate.params || typeof candidate.params !== "object" || Array.isArray(candidate.params)) {
    return false;
  }
  return Object.values(candidate.params).every((v) => typeof v === "string");
}

function isValidPipelineDefinition(value: unknown): value is PipelineDefinition {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const candidate = value as {
    id?: unknown;
    name?: unknown;
    description?: unknown;
    builtIn?: unknown;
    steps?: unknown;
  };
  if (typeof candidate.id !== "string" || candidate.id.length === 0) {
    return false;
  }
  if (typeof candidate.name !== "string" || candidate.name.length === 0) {
    return false;
  }
  if (candidate.description !== undefined && typeof candidate.description !== "string") {
    return false;
  }
  if (candidate.builtIn !== undefined && typeof candidate.builtIn !== "boolean") {
    return false;
  }
  return Array.isArray(candidate.steps) && candidate.steps.every(isValidPipelineStep);
}

export async function getSavedPipelines(): Promise<PipelineDefinition[]> {
  const raw = await LocalStorage.getItem<string>(PIPELINES_KEY);
  if (!raw) {
    return [];
  }
  const parsed = requireStoredArray(PIPELINES_KEY, parseStoredJson(PIPELINES_KEY, raw));
  return parsed.filter(isValidPipelineDefinition).map((p) => ({ ...p, steps: p.steps.map(savedStep) }));
}

export async function savePipeline(pipeline: PipelineDefinition): Promise<PipelineDefinition[]> {
  const existing = await getSavedPipelines();
  pipeline = { ...pipeline, steps: pipeline.steps.map(savedStep) };
  const idx = existing.findIndex((p) => p.id === pipeline.id);
  const next = idx >= 0 ? existing.map((p, i) => (i === idx ? pipeline : p)) : [...existing, pipeline];
  await LocalStorage.setItem(PIPELINES_KEY, JSON.stringify(next));
  return next;
}

export async function deletePipeline(id: string): Promise<PipelineDefinition[]> {
  const existing = await getSavedPipelines();
  const next = existing.filter((p) => p.id !== id);
  await LocalStorage.setItem(PIPELINES_KEY, JSON.stringify(next));
  return next;
}

export async function getAllSavedCommandParams(): Promise<SavedCommandParamsMap> {
  const raw = await LocalStorage.getItem<string>(LAST_PARAMS_KEY);
  if (!raw) {
    return {};
  }
  requireStoredObject(LAST_PARAMS_KEY, parseStoredJson(LAST_PARAMS_KEY, raw));
  const parsed = parseSavedCommandParamsMap(raw);
  for (const [commandId, params] of Object.entries(parsed)) {
    parsed[commandId] = savedStep({ commandId, params }).params;
  }
  return parsed;
}

export async function getSavedCommandParams(commandId: string): Promise<Record<string, string> | undefined> {
  const all = await getAllSavedCommandParams();
  return all[commandId];
}

export async function saveCommandParams(
  command: CommandDefinition,
  params: Record<string, string>,
): Promise<SavedCommandParamsMap> {
  const filtered = filterPersistableParams(command, params);
  const existing = await getAllSavedCommandParams();
  if (Object.keys(filtered).length === 0) {
    return existing;
  }
  const next: SavedCommandParamsMap = { ...existing, [command.id]: filtered };
  await LocalStorage.setItem(LAST_PARAMS_KEY, JSON.stringify(next));
  return next;
}

export async function resetCommandParams(commandId: string): Promise<SavedCommandParamsMap> {
  const existing = await getAllSavedCommandParams();
  if (!Object.prototype.hasOwnProperty.call(existing, commandId)) {
    return existing;
  }
  const next: SavedCommandParamsMap = { ...existing };
  delete next[commandId];
  await LocalStorage.setItem(LAST_PARAMS_KEY, JSON.stringify(next));
  return next;
}

export async function getOutputHistory(): Promise<OutputHistoryEntry[]> {
  const raw = await LocalStorage.getItem<string>(OUTPUT_HISTORY_KEY);
  if (!raw) {
    return [];
  }
  requireStoredArray(OUTPUT_HISTORY_KEY, parseStoredJson(OUTPUT_HISTORY_KEY, raw));
  const policy = await getOutputHistoryRetentionPolicy().catch(() => DEFAULT_OUTPUT_HISTORY_RETENTION);
  return parseOutputHistory(raw, policy.maxItems);
}

export interface RecordOutputHistoryResult {
  saved: boolean;
  entryId?: string;
  entries?: OutputHistoryEntry[];
  reason?: "empty_entry" | "corrupt_storage" | "write_error";
  error?: unknown;
}

export async function recordOutputHistoryEntry(entry: OutputHistoryEntry | null): Promise<OutputHistoryEntry[]> {
  const existing = await getOutputHistory();
  if (entry === null) {
    return existing;
  }
  const policy = await getOutputHistoryRetentionPolicy().catch(() => DEFAULT_OUTPUT_HISTORY_RETENTION);
  const next = prependOutputHistory(existing, entry, policy.maxItems);
  await LocalStorage.setItem(OUTPUT_HISTORY_KEY, JSON.stringify(next));
  return next;
}

export async function recordOutputHistoryEntrySafe(
  entry: OutputHistoryEntry | null,
): Promise<RecordOutputHistoryResult> {
  if (entry === null) {
    return { saved: false, reason: "empty_entry" };
  }
  try {
    const entries = await recordOutputHistoryEntry(entry);
    return { saved: true, entryId: entry.id, entries };
  } catch (err) {
    const reason = err instanceof CorruptStorageError ? "corrupt_storage" : "write_error";
    return { saved: false, reason, error: err };
  }
}

export async function deleteOutputHistoryEntry(id: string): Promise<OutputHistoryEntry[]> {
  const existing = await getOutputHistory();
  const next = existing.filter((entry) => entry.id !== id);
  await LocalStorage.setItem(OUTPUT_HISTORY_KEY, JSON.stringify(next));
  return next;
}

export async function clearOutputHistory(): Promise<void> {
  await LocalStorage.removeItem(OUTPUT_HISTORY_KEY);
}

export async function getOutputHistoryRetentionPolicy(): Promise<OutputHistoryRetentionPolicy> {
  const raw = await LocalStorage.getItem<string>(OUTPUT_HISTORY_RETENTION_KEY);
  if (!raw) {
    return { ...DEFAULT_OUTPUT_HISTORY_RETENTION };
  }
  const parsed = requireStoredObject(OUTPUT_HISTORY_RETENTION_KEY, parseStoredJson(OUTPUT_HISTORY_RETENTION_KEY, raw));
  const maxItems = parsed.maxItems;
  const maxAgeDays = parsed.maxAgeDays;
  if (typeof maxItems !== "number" || typeof maxAgeDays !== "number") {
    throw new CorruptStorageError(OUTPUT_HISTORY_RETENTION_KEY);
  }
  return validateOutputHistoryRetentionPolicy({ maxItems, maxAgeDays });
}

export async function saveOutputHistoryRetentionPolicy(
  policy: OutputHistoryRetentionPolicy,
): Promise<OutputHistoryRetentionPolicy> {
  const valid = validateOutputHistoryRetentionPolicy(policy);
  await LocalStorage.setItem(OUTPUT_HISTORY_RETENTION_KEY, JSON.stringify(valid));
  return valid;
}

export async function applyOutputHistoryRetention(
  policy: OutputHistoryRetentionPolicy,
  nowMs = Date.now(),
): Promise<{ policy: OutputHistoryRetentionPolicy; removedCount: number; keptCount: number }> {
  const valid = validateOutputHistoryRetentionPolicy(policy);
  const existing = await getOutputHistory();
  const preview = previewOutputHistoryRetention(existing, valid, nowMs);
  await saveOutputHistoryRetentionPolicy(valid);
  if (preview.removedCount > 0) {
    await LocalStorage.setItem(OUTPUT_HISTORY_KEY, JSON.stringify(preview.kept));
  }
  return {
    policy: valid,
    removedCount: preview.removedCount,
    keptCount: preview.kept.length,
  };
}

// --- Named Tool Presets ---

export async function getToolPresets(commandId?: string): Promise<ToolPreset[]> {
  const raw = await LocalStorage.getItem<string>(TOOL_PRESETS_KEY);
  if (!raw) {
    return [];
  }
  requireStoredArray(TOOL_PRESETS_KEY, parseStoredJson(TOOL_PRESETS_KEY, raw));
  const all = parseToolPresets(raw);
  return commandId ? getPresetsForCommand(all, commandId) : all;
}

export async function saveToolPreset(
  command: CommandDefinition,
  name: string,
  params: Record<string, string>,
  options?: CreateToolPresetOptions,
): Promise<ToolPreset[]> {
  const all = await getToolPresets();
  const next = createToolPreset(all, command, name, params, options);
  await LocalStorage.setItem(TOOL_PRESETS_KEY, JSON.stringify(next));
  return getPresetsForCommand(next, command.id);
}

export async function renameToolPresetById(presetId: string, newName: string): Promise<ToolPreset[]> {
  const all = await getToolPresets();
  const next = renameToolPreset(all, presetId, newName);
  await LocalStorage.setItem(TOOL_PRESETS_KEY, JSON.stringify(next));
  return next;
}

export async function duplicateToolPresetById(
  presetId: string,
  options?: DuplicateToolPresetOptions,
): Promise<ToolPreset[]> {
  const all = await getToolPresets();
  const next = duplicateToolPreset(all, presetId, options);
  await LocalStorage.setItem(TOOL_PRESETS_KEY, JSON.stringify(next));
  return next;
}

export async function deleteToolPresetById(presetId: string): Promise<ToolPreset[]> {
  const all = await getToolPresets();
  const next = deleteToolPreset(all, presetId);
  await LocalStorage.setItem(TOOL_PRESETS_KEY, JSON.stringify(next));
  return next;
}

// --- Last Operation (never stores input text or persist:false secrets) ---

function isValidLastOperation(value: unknown): value is LastOperation {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (typeof c.commandId !== "string" || c.commandId.length === 0) {
    return false;
  }
  if (typeof c.timestamp !== "number" || !Number.isFinite(c.timestamp)) {
    return false;
  }
  if (!c.params || typeof c.params !== "object" || Array.isArray(c.params)) {
    return false;
  }
  return Object.values(c.params).every((v) => typeof v === "string");
}

export async function getLastOperation(): Promise<LastOperation | null> {
  const raw = await LocalStorage.getItem<string>(LAST_OPERATION_KEY);
  if (!raw) {
    return null;
  }
  const parsed = parseStoredJson(LAST_OPERATION_KEY, raw);
  if (!isValidLastOperation(parsed)) {
    throw new CorruptStorageError(LAST_OPERATION_KEY);
  }
  return {
    commandId: parsed.commandId,
    params: savedStep({ commandId: parsed.commandId, params: parsed.params }).params,
    timestamp: parsed.timestamp,
  };
}

export async function saveLastOperation(
  command: CommandDefinition,
  params: Record<string, string>,
  nowMs = Date.now(),
): Promise<LastOperation> {
  // Refuse to replace a corrupt record; explicit clears remain available.
  await getLastOperation();
  const filtered = savedStep({
    commandId: command.id,
    params: filterPersistableParams(command, params),
  }).params;
  const entry: LastOperation = {
    commandId: command.id,
    params: filtered,
    timestamp: nowMs,
  };
  await LocalStorage.setItem(LAST_OPERATION_KEY, JSON.stringify(entry));
  return entry;
}

export async function clearLastOperation(): Promise<void> {
  await LocalStorage.removeItem(LAST_OPERATION_KEY);
}
