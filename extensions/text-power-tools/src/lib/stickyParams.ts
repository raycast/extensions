import { CommandDefinition, CommandParameterDef } from "./types";

export type SavedCommandParamsMap = Record<string, Record<string, string>>;

function getParamDefault(param: CommandParameterDef): string {
  if (param.defaultValue !== undefined) {
    return param.defaultValue;
  }
  if (param.type === "select") {
    return param.options?.[0]?.value ?? "";
  }
  return "";
}

function isValidSelectValue(param: CommandParameterDef, value: string): boolean {
  return Boolean(param.options?.some((opt) => opt.value === value));
}

export function getDefaultParams(command: CommandDefinition): Record<string, string> {
  const result: Record<string, string> = {};
  for (const p of command.parameters ?? []) {
    result[p.name] = getParamDefault(p);
  }
  return result;
}

export function filterPersistableParams(
  command: CommandDefinition,
  params: Record<string, string>,
): Record<string, string> {
  const filtered: Record<string, string> = {};
  for (const p of command.parameters ?? []) {
    if (p.persist === false) {
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(params, p.name)) {
      continue;
    }
    const val = params[p.name];
    if (typeof val !== "string") {
      continue;
    }
    if (p.type === "select" && !isValidSelectValue(p, val)) {
      continue;
    }
    filtered[p.name] = val;
  }
  return filtered;
}

export function resolveEffectiveParams(
  command: CommandDefinition,
  savedParams?: Record<string, string>,
  overrides?: Record<string, string>,
): { params: Record<string, string>; usedSaved: boolean; missingRequired: string[] } {
  const params: Record<string, string> = {};
  const missingRequired: string[] = [];
  let usedSaved = false;

  for (const p of command.parameters ?? []) {
    const overrideVal = overrides?.[p.name];
    let resolved: string;

    if (
      typeof overrideVal === "string" &&
      overrideVal !== "" &&
      (p.type !== "select" || isValidSelectValue(p, overrideVal))
    ) {
      resolved = overrideVal;
    } else if (
      p.persist !== false &&
      savedParams &&
      Object.prototype.hasOwnProperty.call(savedParams, p.name) &&
      typeof savedParams[p.name] === "string" &&
      (p.type === "select" ? isValidSelectValue(p, savedParams[p.name]) : !p.required || savedParams[p.name] !== "")
    ) {
      resolved = savedParams[p.name];
      usedSaved = true;
    } else {
      resolved = getParamDefault(p);
    }

    params[p.name] = resolved;
    if (p.required && !resolved) {
      missingRequired.push(p.label);
    }
  }

  return { params, usedSaved, missingRequired };
}

/**
 * Lightweight command/persist:false lookup used by storage and direct commands without importing the whole registry.
 * Keep in sync with parameters marked `persist: false` (a registry parity test guards drift).
 */
const NON_PERSISTABLE_PARAM_NAMES: Readonly<Record<string, readonly string[]>> = {
  "textPowerTools.jwt": ["secret"],
  "textPowerTools.setTextSlot": ["content"],
  "textPowerTools.compareTextLists": ["secondInput"],
  "textPowerTools.convertCaseToCase": ["occurrences"],
  "textPowerTools.prettifyMinify": ["autoDetect"],
  "textPowerTools.hashText": ["expectedHash"],
};

export function stripNonPersistableParams(commandId: string, params: Record<string, string>): Record<string, string> {
  const blocked = NON_PERSISTABLE_PARAM_NAMES[commandId];
  const filtered: Record<string, string> = { ...params };
  if (blocked) {
    for (const name of blocked) {
      delete filtered[name];
    }
  }
  return filtered;
}

export function parseSavedCommandParamsMap(raw: string | undefined): SavedCommandParamsMap {
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: SavedCommandParamsMap = {};
    for (const [commandId, entry] of Object.entries(parsed)) {
      if (!commandId || !entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const cleanParams: Record<string, string> = {};
      let hasAny = false;
      for (const [key, val] of Object.entries(entry)) {
        if (key && typeof val === "string") {
          cleanParams[key] = val;
          hasAny = true;
        }
      }
      if (hasAny) {
        result[commandId] = cleanParams;
      }
    }
    return result;
  } catch {
    return {};
  }
}
