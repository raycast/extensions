import { containsSecretField } from "./validate";
import {
  createDefaultDeveloperSettings,
  DEVELOPER_DOCUMENT_VERSION,
  DEVELOPER_STORAGE_KEY,
  validateDeveloperSettings,
  type DeveloperSettings,
} from "./developer-settings";

export type DeveloperStorage = {
  getItem: (key: string) => Promise<unknown>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type DeveloperLoadResult =
  | { status: "missing"; settings: DeveloperSettings }
  | { status: "valid"; settings: DeveloperSettings }
  | { status: "corrupt" }
  | { status: "unsupported-version" };

export type DeveloperSaveFailure = "invalid" | "read-only" | "corrupt" | "save";

export type DeveloperSaveResult =
  { ok: true; settings: DeveloperSettings } | { ok: false; reason: DeveloperSaveFailure };

export type DeveloperStore = {
  load: () => Promise<DeveloperLoadResult>;
  save: (settings: DeveloperSettings) => Promise<DeveloperSaveResult>;
  resetCorrupt: (confirmed: boolean) => Promise<DeveloperSaveResult>;
};

export function serializeDeveloperSettings(settings: DeveloperSettings): string {
  const validated = validateDeveloperSettings(settings);
  if (!validated.ok) {
    throw new Error("Could not save developer settings.");
  }
  return JSON.stringify({ version: DEVELOPER_DOCUMENT_VERSION, settings: validated.settings });
}

export function parseDeveloperDocument(raw: unknown): DeveloperLoadResult {
  if (raw === undefined || raw === null) {
    return { status: "missing", settings: createDefaultDeveloperSettings() };
  }
  if (typeof raw !== "string") {
    return { status: "corrupt" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "corrupt" };
  }
  if (!isRecord(parsed)) {
    return { status: "corrupt" };
  }
  const keys = Object.keys(parsed);
  if (keys.length !== 2 || !Object.hasOwn(parsed, "version") || !Object.hasOwn(parsed, "settings")) {
    return { status: "corrupt" };
  }
  if (typeof parsed.version !== "number" || !Number.isInteger(parsed.version)) {
    return { status: "corrupt" };
  }
  if (parsed.version !== DEVELOPER_DOCUMENT_VERSION) {
    return { status: "unsupported-version" };
  }
  if (containsSecretField(parsed)) {
    return { status: "corrupt" };
  }
  const validated = validateDeveloperSettings(parsed.settings);
  if (!validated.ok) {
    return { status: "corrupt" };
  }
  return { status: "valid", settings: validated.settings };
}

export function createDeveloperStore(storage: DeveloperStorage): DeveloperStore {
  let tail: Promise<void> = Promise.resolve();
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const run = tail.then(work, work);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const read = async (): Promise<DeveloperLoadResult> => {
    try {
      return parseDeveloperDocument(await storage.getItem(DEVELOPER_STORAGE_KEY));
    } catch {
      return { status: "corrupt" };
    }
  };

  const writeDefaults = async (): Promise<DeveloperSaveResult> => {
    const settings = createDefaultDeveloperSettings();
    try {
      await storage.setItem(DEVELOPER_STORAGE_KEY, serializeDeveloperSettings(settings));
      return { ok: true, settings };
    } catch {
      return { ok: false, reason: "save" };
    }
  };

  return {
    load(): Promise<DeveloperLoadResult> {
      return enqueue(read);
    },

    save(settings: DeveloperSettings): Promise<DeveloperSaveResult> {
      return enqueue(async () => {
        const loaded = await read();
        if (loaded.status === "unsupported-version") {
          return { ok: false, reason: "read-only" };
        }
        if (loaded.status === "corrupt") {
          return { ok: false, reason: "corrupt" };
        }
        const validated = validateDeveloperSettings(settings);
        if (!validated.ok) {
          return { ok: false, reason: "invalid" };
        }
        try {
          await storage.setItem(DEVELOPER_STORAGE_KEY, serializeDeveloperSettings(validated.settings));
          return { ok: true, settings: validated.settings };
        } catch {
          return { ok: false, reason: "save" };
        }
      });
    },

    resetCorrupt(confirmed: boolean): Promise<DeveloperSaveResult> {
      return enqueue(async () => {
        const loaded = await read();
        if (loaded.status === "unsupported-version") {
          return { ok: false, reason: "read-only" };
        }
        if (loaded.status !== "corrupt") {
          return { ok: false, reason: "invalid" };
        }
        if (!confirmed) {
          return { ok: false, reason: "corrupt" };
        }
        return writeDefaults();
      });
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
