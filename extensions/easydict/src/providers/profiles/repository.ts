/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { LocalStorage } from "@raycast/api";

import { PROVIDER_ICON_NAMES, type ProviderIconConfig } from "@/core/results/types";
import { createTimer } from "@/shared/logger";
import { isRecord } from "@/shared/validation";

import {
  type AIProviderProfile,
  type BuiltinEnabledOverrides,
  type JSONOutputMode,
  type LegacyAIProviderAssignment,
  type StoredAIProviderState,
  type StoredAIProviderStateV1,
  type TokenLimitMode,
  type WordResultMode,
} from "./types";

export const AI_PROVIDER_STORAGE_KEY = "ai-provider-profiles";
const LOG_LABEL = "AI Providers";
let providerStateUpdateQueue = Promise.resolve();

export type AIProviderLoadResult =
  | { kind: "missing"; state: StoredAIProviderStateV1 | StoredAIProviderState }
  | { kind: "ready"; state: StoredAIProviderStateV1 | StoredAIProviderState }
  | { kind: "invalid"; rawValue: string; message: string }
  | { kind: "unsupported"; rawValue: string; version: unknown }
  | { kind: "error"; error: Error };

export function createEmptyAIProviderState(): StoredAIProviderState {
  return { version: 2, profiles: [], migratedLegacyProviders: [] };
}

export async function loadAIProviderState(): Promise<AIProviderLoadResult> {
  const timer = createTimer(LOG_LABEL);
  try {
    const rawValue = await LocalStorage.getItem<string>(AI_PROVIDER_STORAGE_KEY);
    if (rawValue === undefined) {
      timer.done("no saved profiles");
      return { kind: "missing", state: createEmptyAIProviderState() };
    }

    let value: unknown;
    try {
      value = JSON.parse(rawValue);
    } catch {
      timer.done("invalid stored configuration");
      return { kind: "invalid", rawValue, message: "The saved provider configuration is not valid JSON." };
    }

    if (!isRecord(value) || (value.version !== 1 && value.version !== 2)) {
      timer.done("unsupported stored configuration");
      return { kind: "unsupported", rawValue, version: isRecord(value) ? value.version : undefined };
    }
    if (!isStoredAIProviderStateV1(value) && !isStoredAIProviderState(value)) {
      timer.done("invalid stored configuration");
      return { kind: "invalid", rawValue, message: "The saved provider configuration has an invalid shape." };
    }
    timer.done(`loaded ${value.profiles.length} profiles`);
    return { kind: "ready", state: value };
  } catch (error) {
    timer.fail("load failed");
    return { kind: "error", error: error instanceof Error ? error : new Error(String(error)) };
  }
}

export async function saveAIProviderState(state: StoredAIProviderState): Promise<void> {
  if (!isStoredAIProviderState(state)) {
    throw new Error("Refusing to save an invalid AI provider configuration.");
  }
  await enqueueProviderStateUpdate(() => writeAIProviderState(state));
}

export function updateAIProviderState(
  update: (state: StoredAIProviderState) => StoredAIProviderState,
): Promise<StoredAIProviderState> {
  return enqueueProviderStateUpdate(async () => {
    const result = await loadAIProviderState();
    if ((result.kind !== "missing" && result.kind !== "ready") || result.state.version !== 2) {
      throw new Error("AI provider configuration is not available for updates.");
    }

    const nextState = update(result.state);
    if (!isStoredAIProviderState(nextState)) {
      throw new Error("Refusing to save an invalid AI provider configuration.");
    }
    await writeAIProviderState(nextState);
    return nextState;
  });
}

async function writeAIProviderState(state: StoredAIProviderState): Promise<void> {
  await LocalStorage.setItem(AI_PROVIDER_STORAGE_KEY, JSON.stringify(state));
}

export function fallbackAIProviderToPromptJSON(profileId: string): Promise<boolean> {
  return enqueueProviderStateUpdate(async () => {
    const result = await loadAIProviderState();
    if (result.kind !== "ready" || result.state.version !== 2) return false;

    const profileIndex = result.state.profiles.findIndex((profile) => profile.id === profileId);
    const profile = result.state.profiles[profileIndex];
    if (!profile || profile.adapter !== "openai-compatible") return false;
    if (profile.jsonOutputMode === "prompt") return true;

    const profiles = [...result.state.profiles];
    profiles[profileIndex] = { ...profile, jsonOutputMode: "prompt" };
    await writeAIProviderState({ ...result.state, profiles });
    return true;
  });
}

function enqueueProviderStateUpdate<Result>(update: () => Promise<Result>): Promise<Result> {
  const pending = providerStateUpdateQueue.then(update);
  providerStateUpdateQueue = pending.then(
    () => undefined,
    () => undefined,
  );
  return pending;
}

function isStoredAIProviderState(value: unknown): value is StoredAIProviderState {
  if (!isRecord(value) || value.version !== 2 || !isProviderStateBody(value)) return false;
  const migrated = value.migratedLegacyProviders;
  if (
    !Array.isArray(migrated) ||
    !migrated.every((provider) => provider === "openai" || provider === "gemini") ||
    new Set(migrated).size !== migrated.length
  ) {
    return false;
  }
  if (value.builtinEnabled !== undefined && !isBuiltinEnabledOverrides(value.builtinEnabled)) return false;
  if (value.legacyProviderAssignments === undefined) return true;
  if (!isLegacyProviderAssignments(value.legacyProviderAssignments)) return false;
  return Object.keys(value.legacyProviderAssignments).every((provider) => migrated.includes(provider));
}

function isBuiltinEnabledOverrides(value: unknown): value is BuiltinEnabledOverrides {
  if (!isRecord(value)) return false;
  return Object.entries(value).every(([key, enabled]) => key.trim().length > 0 && typeof enabled === "boolean");
}

export function isStoredAIProviderStateV1(value: unknown): value is StoredAIProviderStateV1 {
  if (!isRecord(value) || value.version !== 1 || !isProviderStateBody(value)) return false;
  if (value.legacyProviderAssignments !== undefined && !isLegacyProviderAssignments(value.legacyProviderAssignments))
    return false;
  return true;
}

function isProviderStateBody(value: Record<string, unknown>): boolean {
  if (!Array.isArray(value.profiles)) return false;
  if (value.providerOrder !== undefined && !isProviderOrder(value.providerOrder)) return false;
  if (!value.profiles.every(isAIProviderProfile)) return false;
  const profileIds = value.profiles.map((profile) => profile.id);
  return new Set(profileIds).size === profileIds.length;
}

function isLegacyProviderAssignments(
  value: unknown,
): value is NonNullable<StoredAIProviderState["legacyProviderAssignments"]> {
  if (!isRecord(value)) return false;
  const allowedProviders = new Set(["openai", "gemini"]);
  const assignedProfileIds = new Set<string>();
  for (const [provider, assignment] of Object.entries(value)) {
    if (!allowedProviders.has(provider) || !isLegacyProviderAssignment(assignment)) return false;
    if (assignment.kind === "profile") {
      if (assignedProfileIds.has(assignment.profileId)) return false;
      assignedProfileIds.add(assignment.profileId);
    }
  }
  return true;
}

function isLegacyProviderAssignment(value: unknown): value is LegacyAIProviderAssignment {
  if (!isRecord(value)) return false;
  return (
    value.kind === "retired" || (value.kind === "profile" && typeof value.profileId === "string" && !!value.profileId)
  );
}

function isProviderOrder(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((key) => typeof key === "string" && key.trim().length > 0) &&
    new Set(value).size === value.length
  );
}

function isAIProviderProfile(value: unknown): value is AIProviderProfile {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.name !== "string" ||
    !value.name ||
    typeof value.enabled !== "boolean" ||
    typeof value.order !== "number" ||
    !Number.isFinite(value.order) ||
    !isProviderIconConfig(value.icon) ||
    !isWordResultMode(value.wordResultMode)
  ) {
    return false;
  }

  if (value.adapter === "raycast-ai") {
    return typeof value.model === "string" && value.model.length > 0;
  }

  return (
    value.adapter === "openai-compatible" &&
    typeof value.endpoint === "string" &&
    typeof value.model === "string" &&
    typeof value.apiKey === "string" &&
    (value.website === undefined || typeof value.website === "string") &&
    isTokenLimitMode(value.tokenLimitMode) &&
    isJSONOutputMode(value.jsonOutputMode)
  );
}

function isProviderIconConfig(value: unknown): value is ProviderIconConfig {
  if (!isRecord(value) || typeof value.kind !== "string") return false;
  switch (value.kind) {
    case "preset":
      return typeof value.name === "string" && PROVIDER_ICON_NAMES.some((name) => name === value.name);
    case "remote":
      return typeof value.url === "string";
    case "favicon":
      return value.website === undefined || typeof value.website === "string";
    case "initials":
      return true;
    default:
      return false;
  }
}

function isTokenLimitMode(value: unknown): value is TokenLimitMode {
  return value === "max-tokens" || value === "max-completion-tokens";
}

function isJSONOutputMode(value: unknown): value is JSONOutputMode {
  return value === "prompt" || value === "json-object";
}

function isWordResultMode(value: unknown): value is WordResultMode {
  return value === "translation" || value === "dictionary";
}
