import { filterPersistableParams } from "./stickyParams";
import { CommandDefinition } from "./types";

export const TOOL_PRESETS_KEY = "toolPresets.v1";

export interface ToolPreset {
  id: string;
  commandId: string;
  name: string;
  params: Record<string, string>;
  updatedAt: number;
}

export interface CreateToolPresetOptions {
  id?: string;
  nowMs?: number;
  overwrite?: boolean;
}

export interface RenameToolPresetOptions {
  nowMs?: number;
}

export interface DuplicateToolPresetOptions {
  id?: string;
  name?: string;
  nowMs?: number;
}

function isValidStringMap(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((v) => typeof v === "string");
}

function isValidToolPreset(value: unknown): value is ToolPreset {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === "string" &&
    c.id.length > 0 &&
    typeof c.commandId === "string" &&
    c.commandId.length > 0 &&
    typeof c.name === "string" &&
    c.name.trim().length > 0 &&
    isValidStringMap(c.params) &&
    typeof c.updatedAt === "number" &&
    Number.isFinite(c.updatedAt)
  );
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Preset name cannot be empty.");
  }
  return trimmed;
}

function namesMatch(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

function generatePresetId(nowMs: number): string {
  return `preset.${nowMs.toString(36)}.${Math.random().toString(36).slice(2, 8)}`;
}

export function parseToolPresets(raw: string | undefined): ToolPreset[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidToolPreset).map((preset) => ({
      ...preset,
      name: preset.name.trim(),
      params: { ...preset.params },
    }));
  } catch {
    return [];
  }
}

export function createToolPreset(
  existing: readonly ToolPreset[],
  command: CommandDefinition,
  name: string,
  params: Record<string, string>,
  options: CreateToolPresetOptions = {},
): ToolPreset[] {
  const normalizedName = normalizeName(name);
  const filteredParams = filterPersistableParams(command, params);
  const nowMs = options.nowMs ?? Date.now();

  const duplicateIndex = existing.findIndex(
    (preset) => preset.commandId === command.id && namesMatch(preset.name, normalizedName),
  );

  if (duplicateIndex !== -1) {
    if (!options.overwrite) {
      throw new Error(`A preset named "${normalizedName}" already exists for "${command.title}".`);
    }
    return existing.map((preset, index) =>
      index === duplicateIndex
        ? {
            ...preset,
            name: normalizedName,
            params: filteredParams,
            updatedAt: nowMs,
          }
        : preset,
    );
  }

  const created: ToolPreset = {
    id: options.id ?? generatePresetId(nowMs),
    commandId: command.id,
    name: normalizedName,
    params: filteredParams,
    updatedAt: nowMs,
  };

  return [...existing, created];
}

export function renameToolPreset(
  existing: readonly ToolPreset[],
  presetId: string,
  newName: string,
  options: RenameToolPresetOptions = {},
): ToolPreset[] {
  const target = existing.find((preset) => preset.id === presetId);
  if (!target) {
    throw new Error(`Preset "${presetId}" not found.`);
  }

  const normalizedName = normalizeName(newName);
  const conflict = existing.some(
    (preset) =>
      preset.id !== presetId && preset.commandId === target.commandId && namesMatch(preset.name, normalizedName),
  );
  if (conflict) {
    throw new Error(`A preset named "${normalizedName}" already exists for this command.`);
  }

  const nowMs = options.nowMs ?? Date.now();
  return existing.map((preset) =>
    preset.id === presetId
      ? {
          ...preset,
          name: normalizedName,
          updatedAt: nowMs,
        }
      : preset,
  );
}

function buildUniqueCopyName(existing: readonly ToolPreset[], source: ToolPreset): string {
  const base = `${source.name} Copy`;
  const isTaken = (candidate: string) =>
    existing.some((preset) => preset.commandId === source.commandId && namesMatch(preset.name, candidate));

  if (!isTaken(base)) {
    return base;
  }
  let counter = 2;
  while (isTaken(`${base} ${counter}`)) {
    counter += 1;
  }
  return `${base} ${counter}`;
}

export function duplicateToolPreset(
  existing: readonly ToolPreset[],
  presetId: string,
  options: DuplicateToolPresetOptions = {},
): ToolPreset[] {
  const source = existing.find((preset) => preset.id === presetId);
  if (!source) {
    throw new Error(`Preset "${presetId}" not found.`);
  }

  let nextName: string;
  if (options.name !== undefined) {
    nextName = normalizeName(options.name);
    const conflict = existing.some(
      (preset) => preset.commandId === source.commandId && namesMatch(preset.name, nextName),
    );
    if (conflict) {
      throw new Error(`A preset named "${nextName}" already exists for this command.`);
    }
  } else {
    nextName = buildUniqueCopyName(existing, source);
  }

  const nowMs = options.nowMs ?? Date.now();
  const copy: ToolPreset = {
    id: options.id ?? generatePresetId(nowMs),
    commandId: source.commandId,
    name: nextName,
    params: { ...source.params },
    updatedAt: nowMs,
  };

  return [...existing, copy];
}

export function deleteToolPreset(existing: readonly ToolPreset[], presetId: string): ToolPreset[] {
  return existing.filter((preset) => preset.id !== presetId);
}

export function getPresetsForCommand(presets: readonly ToolPreset[], commandId: string): ToolPreset[] {
  return presets.filter((preset) => preset.commandId === commandId);
}
