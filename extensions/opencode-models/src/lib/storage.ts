export interface StorageAdapter {
  getItem<T extends string>(key: string): Promise<T | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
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
const SESSIONS_KEY = "opencode-models:sessions:v1";
const LAST_GC_KEY = "opencode-models:last-gc:v1";
const PROJECT_CACHE_KEY = "opencode-models:projects:v1";

/**
 * In-memory StorageAdapter implementation for unit testing outside Raycast.
 */
export function createMemoryStorage(): StorageAdapter {
  const map = new Map<string, string>();
  return {
    async getItem<T extends string>(key: string): Promise<T | undefined> {
      return map.get(key) as T | undefined;
    },
    async setItem(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
    async removeItem(key: string): Promise<void> {
      map.delete(key);
    },
  };
}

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

export async function loadSessionMap(storage: StorageAdapter): Promise<SessionMap> {
  const parsed = safeParseJson<Record<string, unknown>>(await storage.getItem(SESSIONS_KEY), {});
  const out: SessionMap = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (v && typeof v === "object" && typeof (v as StoredSessionRecord).opencodeSessionId === "string") {
      out[k] = v as StoredSessionRecord;
    }
  }
  return out;
}

export async function saveSessionMap(storage: StorageAdapter, sessions: SessionMap): Promise<void> {
  await storage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

export async function getStoredSession(
  storage: StorageAdapter,
  raycastSessionId: string,
): Promise<StoredSessionRecord | undefined> {
  const map = await loadSessionMap(storage);
  return map[raycastSessionId];
}

export async function upsertStoredSession(
  storage: StorageAdapter,
  raycastSessionId: string,
  record: StoredSessionRecord,
): Promise<void> {
  const map = await loadSessionMap(storage);
  map[raycastSessionId] = record;
  await saveSessionMap(storage, map);
}

export async function deleteStoredSession(storage: StorageAdapter, raycastSessionId: string): Promise<void> {
  const map = await loadSessionMap(storage);
  if (raycastSessionId in map) {
    delete map[raycastSessionId];
    await saveSessionMap(storage, map);
  }
}

export async function clearStoredSessions(storage: StorageAdapter): Promise<void> {
  await storage.removeItem(SESSIONS_KEY);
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
