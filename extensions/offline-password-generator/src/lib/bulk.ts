import { randomUUID } from "node:crypto";
import { clonePasswordConfig } from "./clone-config";
import { isPasswordType } from "./modes";
import { prepareGeneration } from "./password-result";
import { applyProfile, type PasswordProfile } from "./profiles";
import { type RandomInt } from "./generate";
import { type PasswordConfig, type PasswordResult, type PasswordType } from "./types";

export type BulkSource = { kind: "current" } | { kind: "profile"; id: string };

export type BulkItem = {
  id: string;
  password: string;
  result: PasswordResult;
};

export function supportsPasswordBatch(config: PasswordConfig): boolean {
  return isPasswordType(config.type);
}

export function validateBatchSize(value: number): boolean {
  return Number.isInteger(value) && value >= 2 && value <= 100;
}

export function resolveBulkConfig(
  saved: PasswordConfig,
  profiles: readonly PasswordProfile[],
  source: BulkSource,
): PasswordConfig | null {
  const copy = clonePasswordConfig(saved);
  if (source.kind === "current") {
    return copy;
  }
  const profile = profiles.find((item) => item.id === source.id);
  if (!profile) {
    return null;
  }
  return applyProfile(copy, profile);
}

function itemFrom(
  id: string,
  password: string,
  prepared: { type: PasswordType; entropyBits: number; strength: PasswordResult["strength"] },
): BulkItem {
  return {
    id,
    password,
    result: {
      password,
      type: prepared.type,
      entropyBits: prepared.entropyBits,
      strength: prepared.strength,
      length: password.length,
    },
  };
}

export function createBulkBatch(
  config: PasswordConfig,
  count: number,
  randomInt?: RandomInt,
  nextId: () => string = () => randomUUID(),
): BulkItem[] {
  if (!validateBatchSize(count)) {
    throw new Error("Enter a whole number from 2 to 100.");
  }
  const prepared = prepareGeneration(config, randomInt);
  const items: BulkItem[] = [];
  for (let index = 0; index < count; index += 1) {
    items.push(itemFrom(nextId(), prepared.sample(), prepared));
  }
  return items;
}

export function pruneBulkSelection(selected: readonly string[], items: readonly { id: string }[]): string[] {
  const ids = new Set(items.map((item) => item.id));
  return selected.filter((id) => ids.has(id));
}

export function regenerateBulkItems(
  items: readonly BulkItem[],
  itemIds: readonly string[],
  config: PasswordConfig,
  randomInt?: RandomInt,
): BulkItem[] | null {
  const selected = new Set(itemIds);
  if ([...selected].some((id) => !items.some((item) => item.id === id))) {
    return null;
  }
  const prepared = prepareGeneration(config, randomInt);
  return items.map((item) => (selected.has(item.id) ? itemFrom(item.id, prepared.sample(), prepared) : item));
}

export function regenerateBulkItem(
  items: readonly BulkItem[],
  itemId: string,
  config: PasswordConfig,
  randomInt?: RandomInt,
  nextId: () => string = () => itemId,
): BulkItem[] | null {
  if (!items.some((item) => item.id === itemId)) {
    return null;
  }
  const prepared = prepareGeneration(config, randomInt);
  return items.map((item) => (item.id === itemId ? itemFrom(nextId(), prepared.sample(), prepared) : item));
}

export async function collectBatch(options: {
  config: PasswordConfig;
  count: number;
  isCancelled: () => boolean;
  yieldTurn: () => Promise<void>;
  randomInt?: RandomInt;
  nextId?: () => string;
}): Promise<{ ok: true; items: BulkItem[] } | { ok: false; reason: "cancelled" | "failed" }> {
  if (!validateBatchSize(options.count) || !supportsPasswordBatch(options.config)) {
    return { ok: false, reason: "failed" };
  }
  let prepared: ReturnType<typeof prepareGeneration>;
  try {
    prepared = prepareGeneration(options.config, options.randomInt);
  } catch {
    return { ok: false, reason: "failed" };
  }
  const items: BulkItem[] = [];
  const nextId = options.nextId ?? (() => randomUUID());
  for (let index = 0; index < options.count; index += 1) {
    if (options.isCancelled()) {
      return { ok: false, reason: "cancelled" };
    }
    try {
      items.push(itemFrom(nextId(), prepared.sample(), prepared));
    } catch {
      return { ok: false, reason: "failed" };
    }
    await options.yieldTurn();
    if (options.isCancelled()) {
      return { ok: false, reason: "cancelled" };
    }
  }
  return { ok: true, items };
}
