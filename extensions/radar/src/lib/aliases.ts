import { LocalStorage } from "@raycast/api";

export const ALIAS_STORAGE_KEY = "radar.networkAliases.v1";
export const MAX_ALIAS_LENGTH = 64;

// Matches ASCII C0 controls (\u0000-\u001F), DEL (\u007F), and C1 controls (\u0080-\u009F).
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F-\u009F]/;

export type AliasMap = Record<string, string>;
export type HiddenOriginalMap = Record<string, boolean>;

export interface AliasStoreData {
  readonly aliases: AliasMap;
  readonly hiddenOriginals: HiddenOriginalMap;
}

export type AliasValidationResult =
  | { readonly ok: true; readonly kind: "alias"; readonly alias: string }
  | { readonly ok: true; readonly kind: "reset" }
  | { readonly ok: false; readonly error: string };

export interface NetworkDisplayInfo {
  readonly title: string;
  readonly subtitle?: string;
  readonly keywords: string[];
  readonly alias?: string;
  readonly hasAlias: boolean;
  readonly isOriginalHidden: boolean;
}

export type AliasSaveResult =
  | {
      readonly action: "saved";
      readonly alias: string;
      readonly aliases: AliasMap;
      readonly hiddenOriginals: HiddenOriginalMap;
    }
  | { readonly action: "reset"; readonly aliases: AliasMap; readonly hiddenOriginals: HiddenOriginalMap };

/**
 * Returns the exact SSID key used for alias storage.
 * SSIDs are octet sequences (e.g. NFC vs NFD forms are distinct networks).
 */
export function normalizeSsidKey(ssid: string): string {
  return ssid;
}

/**
 * Validates and classifies a user-entered network nickname against the real SSID.
 * - Treats an exact match with `realSsid` (before trimming, e.g. leading-space SSIDs) as a reset.
 * - Trims surrounding whitespace for ordinary nicknames.
 * - Rejects empty strings, lengths > 64 characters, and any control characters.
 * - Treats a trimmed input matching `realSsid` as a reset.
 */
export function validateAliasInput(rawAlias: string, realSsid: string): AliasValidationResult {
  if (rawAlias === realSsid) {
    return { ok: true, kind: "reset" };
  }
  const trimmed = rawAlias.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Nickname cannot be empty." };
  }
  if ([...trimmed].length > MAX_ALIAS_LENGTH) {
    return { ok: false, error: `Nickname must be ${MAX_ALIAS_LENGTH} characters or fewer.` };
  }
  if (CONTROL_CHAR_REGEX.test(trimmed)) {
    return { ok: false, error: "Nickname cannot contain control characters." };
  }
  if (trimmed === realSsid) {
    return { ok: true, kind: "reset" };
  }
  return { ok: true, kind: "alias", alias: trimmed };
}

/**
 * Form-compatible validator returning an error message string or `undefined` when valid.
 */
export function validateAlias(rawAlias: string, realSsid: string): string | undefined {
  const result = validateAliasInput(rawAlias, realSsid);
  return result.ok ? undefined : result.error;
}

function createEmptyNullProtoMap<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

function setOwnDataProperty<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function sanitizeAliasMap(raw: unknown): AliasMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptyNullProtoMap<string>();
  }

  const next = createEmptyNullProtoMap<string>();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "string") {
      continue;
    }
    const normalizedKey = normalizeSsidKey(key);
    if (normalizedKey.length === 0) {
      continue;
    }
    const validation = validateAliasInput(value, normalizedKey);
    if (validation.ok && validation.kind === "alias") {
      setOwnDataProperty(next, normalizedKey, validation.alias);
    }
  }
  return next;
}

function sanitizeHiddenOriginalMap(raw: unknown, validAliases: Readonly<AliasMap>): HiddenOriginalMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptyNullProtoMap<boolean>();
  }

  const next = createEmptyNullProtoMap<boolean>();
  for (const [key, value] of Object.entries(raw)) {
    if (value !== true) {
      continue;
    }
    const normalizedKey = normalizeSsidKey(key);
    if (normalizedKey.length > 0 && Object.hasOwn(validAliases, normalizedKey)) {
      setOwnDataProperty(next, normalizedKey, true);
    }
  }
  return next;
}

function sanitizeAliasStore(raw: unknown): AliasStoreData {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { aliases: createEmptyNullProtoMap<string>(), hiddenOriginals: createEmptyNullProtoMap<boolean>() };
  }

  const record = raw as Record<string, unknown>;
  const hasStructuredKeys =
    Object.hasOwn(record, "aliases") &&
    typeof record.aliases === "object" &&
    record.aliases !== null &&
    !Array.isArray(record.aliases);

  if (hasStructuredKeys) {
    const aliases = sanitizeAliasMap(record.aliases);
    const hiddenOriginals = sanitizeHiddenOriginalMap(record.hiddenOriginals, aliases);
    return { aliases, hiddenOriginals };
  }

  // Backward-compatible fallback for legacy flat `{ [ssid]: alias }` payloads.
  const aliases = sanitizeAliasMap(raw);
  return { aliases, hiddenOriginals: createEmptyNullProtoMap<boolean>() };
}

function cloneMapWithUpdates<T>(source: Readonly<Record<string, T>>, omitKey?: string): Record<string, T> {
  const next = createEmptyNullProtoMap<T>();
  for (const [key, value] of Object.entries(source)) {
    if (omitKey !== undefined && key === omitKey) {
      continue;
    }
    setOwnDataProperty(next, key, value);
  }
  return next;
}

async function persistAliasStore(store: AliasStoreData): Promise<void> {
  if (Object.keys(store.aliases).length === 0 && Object.keys(store.hiddenOriginals).length === 0) {
    await LocalStorage.removeItem(ALIAS_STORAGE_KEY);
    return;
  }
  await LocalStorage.setItem(ALIAS_STORAGE_KEY, JSON.stringify(store));
}

/**
 * Reads both local network aliases and per-network `hideOriginal` flags from LocalStorage.
 */
export async function getAliasStore(): Promise<AliasStoreData> {
  const raw = await LocalStorage.getItem<string>(ALIAS_STORAGE_KEY);
  if (!raw) {
    return { aliases: createEmptyNullProtoMap<string>(), hiddenOriginals: createEmptyNullProtoMap<boolean>() };
  }
  try {
    return sanitizeAliasStore(JSON.parse(raw));
  } catch {
    return { aliases: createEmptyNullProtoMap<string>(), hiddenOriginals: createEmptyNullProtoMap<boolean>() };
  }
}

/**
 * Reads all stored local network aliases from Raycast LocalStorage.
 */
export async function getAliases(): Promise<AliasMap> {
  const store = await getAliasStore();
  return store.aliases;
}

let storeMutationQueue: Promise<unknown> = Promise.resolve();

function enqueueStoreMutation<T>(fn: () => Promise<T>): Promise<T> {
  const run = storeMutationQueue.then(fn, fn);
  storeMutationQueue = run.catch(() => undefined);
  return run;
}

/**
 * Validates and saves a local alias for `realSsid`, or removes it (and any `hideOriginal` flag)
 * if the input matches `realSsid` (reset).
 */
export function setAlias(realSsid: string, rawAlias: string): Promise<AliasSaveResult> {
  const validation = validateAliasInput(rawAlias, realSsid);
  if (!validation.ok) {
    return Promise.reject(new Error(validation.error));
  }

  return enqueueStoreMutation(async () => {
    const key = normalizeSsidKey(realSsid);
    const current = await getAliasStore();
    if (validation.kind === "reset") {
      const hasAlias = Object.hasOwn(current.aliases, key);
      const hasHiddenFlag = Object.hasOwn(current.hiddenOriginals, key);
      if (!hasAlias && !hasHiddenFlag) {
        return { action: "reset", aliases: current.aliases, hiddenOriginals: current.hiddenOriginals };
      }
      const nextStore: AliasStoreData = {
        aliases: cloneMapWithUpdates(current.aliases, key),
        hiddenOriginals: cloneMapWithUpdates(current.hiddenOriginals, key),
      };
      await persistAliasStore(nextStore);
      return { action: "reset", aliases: nextStore.aliases, hiddenOriginals: nextStore.hiddenOriginals };
    }

    const nextAliases = cloneMapWithUpdates(current.aliases);
    setOwnDataProperty(nextAliases, key, validation.alias);
    const nextStore: AliasStoreData = {
      aliases: nextAliases,
      hiddenOriginals: cloneMapWithUpdates(current.hiddenOriginals),
    };
    await persistAliasStore(nextStore);
    return {
      action: "saved",
      alias: validation.alias,
      aliases: nextStore.aliases,
      hiddenOriginals: nextStore.hiddenOriginals,
    };
  });
}

/**
 * Removes any stored local alias and `hideOriginal` flag for `realSsid`.
 * Skips writing to LocalStorage when neither entry exists.
 */
export function removeAlias(realSsid: string): Promise<AliasMap> {
  return enqueueStoreMutation(async () => {
    const key = normalizeSsidKey(realSsid);
    const current = await getAliasStore();
    const hasAlias = Object.hasOwn(current.aliases, key);
    const hasHiddenFlag = Object.hasOwn(current.hiddenOriginals, key);
    if (!hasAlias && !hasHiddenFlag) {
      return current.aliases;
    }

    const nextStore: AliasStoreData = {
      aliases: cloneMapWithUpdates(current.aliases, key),
      hiddenOriginals: cloneMapWithUpdates(current.hiddenOriginals, key),
    };
    await persistAliasStore(nextStore);
    return nextStore.aliases;
  });
}

/**
 * Sets or clears the per-network `hideOriginal` flag for an aliased SSID.
 * Skips writing to LocalStorage if no alias exists for `realSsid` or the flag is unchanged.
 */
export function setHideOriginal(realSsid: string, hideOriginal: boolean): Promise<AliasStoreData> {
  return enqueueStoreMutation(async () => {
    const key = normalizeSsidKey(realSsid);
    const current = await getAliasStore();
    if (!Object.hasOwn(current.aliases, key)) {
      return current;
    }

    const currentlyHidden = Object.hasOwn(current.hiddenOriginals, key) && current.hiddenOriginals[key] === true;
    if (currentlyHidden === hideOriginal) {
      return current;
    }

    const nextHidden = cloneMapWithUpdates(current.hiddenOriginals, key);
    if (hideOriginal) {
      setOwnDataProperty(nextHidden, key, true);
    }
    const nextStore: AliasStoreData = {
      aliases: current.aliases,
      hiddenOriginals: nextHidden,
    };
    await persistAliasStore(nextStore);
    return nextStore;
  });
}

export interface NetworkDisplayOptions {
  readonly showOriginalNames?: boolean;
  readonly hiddenOriginals?: Readonly<HiddenOriginalMap>;
}

/**
 * Computes plain-text display title and search keywords for a network row.
 * When a nickname exists, the original SSID is always hidden from title, subtitle,
 * and search keywords until the nickname is reset.
 */
export function getNetworkDisplayInfo(realSsid: string, aliases: Readonly<AliasMap>): NetworkDisplayInfo {
  const key = normalizeSsidKey(realSsid);
  const alias = Object.hasOwn(aliases, key) ? aliases[key] : undefined;
  if (!alias) {
    return {
      title: realSsid,
      keywords: [realSsid],
      hasAlias: false,
      isOriginalHidden: false,
    };
  }

  return {
    title: alias,
    keywords: [alias],
    alias,
    hasAlias: true,
    isOriginalHidden: true,
  };
}
