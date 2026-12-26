export type KeyValueStore = {
  getItem: (key: string) => Promise<unknown>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export interface VersionedSpec<T> {
  key: string;
  version: number;
  fallback: () => T;
  /** Returns a clean value, or undefined when `data` is not a valid document of the current version. */
  validate: (data: unknown) => T | undefined;
  /** Upgrades data saved by an older version. Returns undefined when it can't. */
  migrate?: (fromVersion: number, data: unknown) => unknown;
}

export interface VersionedStore<T> {
  read: () => Promise<T>;
  write: (value: T) => Promise<void>;
  update: (change: (current: T) => T) => Promise<T>;
  clear: () => Promise<void>;
}

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function hasDangerousKey(value: unknown, depth = 0): boolean {
  if (depth > 12 || value === null || typeof value !== "object") {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((entry) => hasDangerousKey(entry, depth + 1));
  }
  return Object.keys(value).some(
    (key) => DANGEROUS_KEYS.has(key) || hasDangerousKey((value as Record<string, unknown>)[key], depth + 1),
  );
}

/** Why stored data couldn't be used, or undefined when it was fine (or simply absent). */
export type DamageReason = "unreadable" | "unsafe" | "newer-version" | "not-migratable" | "invalid";

export function inspectDocument<T>(raw: unknown, spec: VersionedSpec<T>): { value: T; damage?: DamageReason } {
  const fail = (damage: DamageReason) => ({ value: spec.fallback(), damage });
  if (typeof raw !== "string") {
    return { value: spec.fallback() };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail("unreadable");
  }
  if (!isRecord(parsed) || typeof parsed.version !== "number") return fail("unreadable");
  if (hasDangerousKey(parsed)) return fail("unsafe");
  let data: unknown = parsed.data;
  if (parsed.version > spec.version) return fail("newer-version");
  if (parsed.version < spec.version) {
    data = spec.migrate?.(parsed.version, data);
    if (data === undefined) return fail("not-migratable");
  }
  const value = spec.validate(data);
  return value === undefined ? fail("invalid") : { value };
}

export function decodeDocument<T>(raw: unknown, spec: VersionedSpec<T>): T {
  return inspectDocument(raw, spec).value;
}

/** May return a promise; the read that found the damage waits for it. */
type DamageHandler = (key: string, reason: DamageReason) => unknown;
let damageHandler: DamageHandler | undefined;

/** Called once per damaged document, after its original text was set aside. The Raycast side shows a toast. */
export function onDamagedData(handler: DamageHandler | undefined) {
  damageHandler = handler;
}

/** Where the original text of a document that couldn't be read is kept. */
export const damagedKey = (key: string) => `${key}.damaged`;

export function encodeDocument<T>(value: T, spec: VersionedSpec<T>): string {
  return JSON.stringify({ version: spec.version, data: value });
}

export function createVersionedStore<T>(storage: KeyValueStore, spec: VersionedSpec<T>): VersionedStore<T> {
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <R>(work: () => Promise<R>): Promise<R> => {
    const run = tail.then(work, work);
    tail = run.catch(() => undefined);
    return run;
  };

  /**
   * Reads the document. If it exists but can't be used (corrupt, from a newer FileKit, or no longer
   * valid), its original text is copied to "<key>.damaged" before anything can overwrite it.
   */
  const readNow = async () => {
    const raw = await storage.getItem(spec.key);
    const { value, damage } = inspectDocument(raw, spec);
    if (damage && typeof raw === "string") {
      const kept = await storage.getItem(damagedKey(spec.key));
      if (kept !== raw) {
        await storage.setItem(damagedKey(spec.key), raw);
        // Awaited, so a background run can't end before the handler has saved its note.
        await damageHandler?.(spec.key, damage);
      }
    }
    return value;
  };

  return {
    read: () => serial(readNow),
    write: (value) => serial(() => storage.setItem(spec.key, encodeDocument(value, spec))),
    update: (change) =>
      serial(async () => {
        const next = change(await readNow());
        await storage.setItem(spec.key, encodeDocument(next, spec));
        return next;
      }),
    clear: () => serial(() => storage.removeItem(spec.key)),
  };
}

export function createMemoryStore(
  initial: Record<string, string> = {},
): KeyValueStore & { dump: () => Record<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    getItem: async (key) => data.get(key),
    setItem: async (key, value) => {
      data.set(key, value);
    },
    removeItem: async (key) => {
      data.delete(key);
    },
    dump: () => Object.fromEntries(data),
  };
}
