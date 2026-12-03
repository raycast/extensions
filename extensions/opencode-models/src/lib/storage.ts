export interface StorageAdapter {
  getItem<T extends string>(key: string): Promise<T | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  allItems(): Promise<Record<string, unknown>>;
}

export interface CurationState {
  disabledProviders: string[];
  disabledModels: string[];
}

export interface StoredSessionRecord {
  opencodeSessionId: string;
  modelKey: string;
  variant?: string;
  systemHash: string;
  messageHashes: string[];
  prefixHashes?: string[];
  pendingToolCallIds: string[];
  lastAssistantMessageId?: string;
  lastUsedAt: number;
}

export type SessionMap = Record<string, StoredSessionRecord>;

const CURATION_KEY = "opencode-models:curation:v1";
const SESSION_KEY_PREFIX = "opencode-models:session:v1:";
const LEGACY_SESSIONS_KEY = "opencode-models:sessions:v1";
const LAST_GC_KEY = "opencode-models:last-gc:v1";
const PROJECT_CACHE_KEY = "opencode-models:projects:v1";

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function loadCuration(storage: StorageAdapter): Promise<CurationState> {
  const parsed = safeParseJson<Partial<CurationState>>(await storage.getItem(CURATION_KEY), {});
  return {
    disabledProviders: Array.isArray(parsed.disabledProviders)
      ? parsed.disabledProviders.filter((x): x is string => typeof x === "string")
      : [],
    disabledModels: Array.isArray(parsed.disabledModels)
      ? parsed.disabledModels.filter((x): x is string => typeof x === "string")
      : [],
  };
}

export async function saveCuration(storage: StorageAdapter, state: CurationState): Promise<void> {
  const normalized: CurationState = {
    disabledProviders: [...new Set(state.disabledProviders)].sort(),
    disabledModels: [...new Set(state.disabledModels)].sort(),
  };
  await storage.setItem(CURATION_KEY, JSON.stringify(normalized));
}

export async function toggleModelEnabled(storage: StorageAdapter, modelId: string): Promise<CurationState> {
  const current = await loadCuration(storage);
  const disabled = new Set(current.disabledModels);
  if (disabled.has(modelId)) {
    disabled.delete(modelId);
  } else {
    disabled.add(modelId);
  }
  const next: CurationState = {
    disabledProviders: current.disabledProviders,
    disabledModels: [...disabled],
  };
  await saveCuration(storage, next);
  return next;
}

export async function toggleProviderEnabled(storage: StorageAdapter, providerID: string): Promise<CurationState> {
  const current = await loadCuration(storage);
  const disabled = new Set(current.disabledProviders);
  if (disabled.has(providerID)) {
    disabled.delete(providerID);
  } else {
    disabled.add(providerID);
  }
  const next: CurationState = {
    disabledProviders: [...disabled],
    disabledModels: current.disabledModels,
  };
  await saveCuration(storage, next);
  return next;
}

export async function setProviderModelsEnabled(
  storage: StorageAdapter,
  providerID: string,
  modelIds: string[],
  enabled: boolean,
): Promise<CurationState> {
  const current = await loadCuration(storage);
  const disabledProviders = new Set(current.disabledProviders);
  const disabledModels = new Set(current.disabledModels);

  if (enabled) {
    disabledProviders.delete(providerID);
    for (const id of modelIds) {
      disabledModels.delete(id);
    }
  } else {
    for (const id of modelIds) {
      disabledModels.add(id);
    }
  }

  const next: CurationState = {
    disabledProviders: [...disabledProviders],
    disabledModels: [...disabledModels],
  };
  await saveCuration(storage, next);
  return next;
}

function sessionKey(raycastSessionId: string): string {
  return `${SESSION_KEY_PREFIX}${raycastSessionId}`;
}

function parseStoredSession(raw: unknown): StoredSessionRecord | undefined {
  const parsed = typeof raw === "string" ? safeParseJson<unknown>(raw, undefined) : raw;
  if (parsed && typeof parsed === "object" && typeof (parsed as StoredSessionRecord).opencodeSessionId === "string") {
    return parsed as StoredSessionRecord;
  }
  return undefined;
}

export async function loadSessionMap(storage: StorageAdapter): Promise<SessionMap> {
  const items = await storage.allItems();
  const out: SessionMap = {};
  for (const [k, v] of Object.entries(items)) {
    if (!k.startsWith(SESSION_KEY_PREFIX)) continue;
    const rcId = k.slice(SESSION_KEY_PREFIX.length);
    if (!rcId) continue;
    const rec = parseStoredSession(v);
    if (rec) {
      out[rcId] = rec;
    }
  }
  return out;
}

export async function getStoredSession(
  storage: StorageAdapter,
  raycastSessionId: string,
): Promise<StoredSessionRecord | undefined> {
  return parseStoredSession(await storage.getItem(sessionKey(raycastSessionId)));
}

export async function upsertStoredSession(
  storage: StorageAdapter,
  raycastSessionId: string,
  record: StoredSessionRecord,
): Promise<void> {
  await storage.setItem(sessionKey(raycastSessionId), JSON.stringify(record));
}

export async function deleteStoredSession(storage: StorageAdapter, raycastSessionId: string): Promise<void> {
  await storage.removeItem(sessionKey(raycastSessionId));
}

export async function clearStoredSessions(storage: StorageAdapter): Promise<void> {
  const items = await storage.allItems();
  const removals = Object.keys(items)
    .filter((k) => k.startsWith(SESSION_KEY_PREFIX) || k === LEGACY_SESSIONS_KEY)
    .map((k) => storage.removeItem(k));
  await Promise.all(removals);
}

export async function getLastGcTimestamp(storage: StorageAdapter): Promise<number> {
  const raw = await storage.getItem(LAST_GC_KEY);
  const parsed = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function setLastGcTimestamp(storage: StorageAdapter, timestamp: number): Promise<void> {
  await storage.setItem(LAST_GC_KEY, String(timestamp));
}

export async function getCachedProjectId(storage: StorageAdapter, workspaceDir: string): Promise<string | undefined> {
  const map = safeParseJson<Record<string, string>>(await storage.getItem(PROJECT_CACHE_KEY), {});
  const id = map[workspaceDir];
  return typeof id === "string" && id.length > 0 ? id : undefined;
}

export async function setCachedProjectId(
  storage: StorageAdapter,
  workspaceDir: string,
  projectId: string,
): Promise<void> {
  const map = safeParseJson<Record<string, string>>(await storage.getItem(PROJECT_CACHE_KEY), {});
  map[workspaceDir] = projectId;
  await storage.setItem(PROJECT_CACHE_KEY, JSON.stringify(map));
}
