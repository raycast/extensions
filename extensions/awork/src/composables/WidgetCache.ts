import { createHash } from "node:crypto";
import type { Cache } from "@raycast/api";
import { localDay } from "./TaskPayload";
import { isTaskSource, taskSources } from "./TaskViews";

export type Account = { userId: string; url: string };
export type Snapshot<T> = Account & { data: T; timestamp: number };

const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const uuid = (value: unknown) => text(value) && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);

// Only this extension's widget namespace is cleared. Token rotations overwrite a single identity slot.
export function prepareCache(cache: Cache, now: Date) {
  const day = localDay(now);
  if (cache.get("day") !== day) {
    cache.clear();
    cache.set("day", day);
  }
}

export function saveAccount(cache: Cache, token: string, { userId, url }: Account) {
  cache.set("account", JSON.stringify({ fingerprint: fingerprint(token), userId, url }));
}

export function cachedAccount(cache: Cache, token: string): Account | undefined {
  const saved = cache.get("account");
  if (!saved) return;
  try {
    const value = JSON.parse(saved);
    if (value.fingerprint !== fingerprint(token)) return;
    const { userId, url } = value;
    if (text(userId) && text(url) && /^https?:\/\//.test(url) && new URL(url).origin === url) return { userId, url };
  } catch {
    // Invalid JSON or workspace URL. A live lookup will replace it.
  }
  cache.remove("account");
}

export const snapshotKey = ({ url, userId }: Account, key: string) => JSON.stringify([url, userId, key]);

function validData(key: string, data: unknown) {
  if (key === "today") return typeof data === "number" && Number.isSafeInteger(data) && data >= 0;
  if (!Array.isArray(data)) return false;
  if (key.startsWith("counts:")) {
    const view = key.slice("counts:".length);
    const sources = view === "all" ? taskSources : [view];
    return (
      data.length === sources.length &&
      data.every(
        (item, index) =>
          isObject(item) &&
          item.source === sources[index] &&
          isTaskSource(sources[index]) &&
          typeof item.count === "number" &&
          Number.isSafeInteger(item.count) &&
          item.count >= 0,
      )
    );
  }
  return (
    key.startsWith("recent:") &&
    data.length <= 12 &&
    data.every(
      (item) =>
        isObject(item) &&
        (item.kind === "project" || item.kind === "task") &&
        uuid(item.id) &&
        text(item.name) &&
        (item.kind !== "project" || item.projectId === item.id) &&
        (item.projectId == null || uuid(item.projectId)) &&
        (item.typeOfWorkId == null || uuid(item.typeOfWorkId)) &&
        (item.isBillable == null || typeof item.isBillable === "boolean") &&
        [item.key, item.projectName, item.updatedOn].every((value) => value == null || typeof value === "string"),
    )
  );
}

export function readSnapshot<T>(cache: Cache, account: Account, key: string, now: Date): Snapshot<T> | undefined {
  const id = snapshotKey(account, key);
  const saved = cache.get(id);
  if (!saved) return;
  try {
    const value = JSON.parse(saved);
    if (
      value.userId === account.userId &&
      value.url === account.url &&
      Number.isSafeInteger(value.timestamp) &&
      localDay(new Date(value.timestamp)) === localDay(now) &&
      validData(key, value.data)
    )
      return value;
  } catch {
    // Discard incomplete writes as well as syntactically valid but unusable snapshots.
  }
  cache.remove(id);
}
