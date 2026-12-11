import { createHash } from "node:crypto";

export type DocumentRevision = { tag: "missing" } | { tag: "string"; value: string } | { tag: "other" };

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export type VersionedStorage = {
  getItem: (key: string) => Promise<unknown>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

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

export function fingerprintDocument(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function revisionOfStoredValue(raw: unknown): DocumentRevision {
  if (raw === undefined || raw === null) {
    return { tag: "missing" };
  }
  if (typeof raw === "string") {
    return { tag: "string", value: fingerprintDocument(raw) };
  }
  return { tag: "other" };
}

export function sameDocumentRevision(left: DocumentRevision, right: DocumentRevision): boolean {
  if (left.tag !== right.tag) {
    return false;
  }
  if (left.tag === "string" && right.tag === "string") {
    return left.value === right.value;
  }
  return true;
}

export function createDocumentQueue(): <T>(work: () => Promise<T>) => Promise<T> {
  let tail: Promise<void> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const run = tail.then(work, work);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}
