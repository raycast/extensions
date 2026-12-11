import { Cache, environment } from "@raycast/api";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout } from "node:timers/promises";
import { connectionId, ConnectionChangedError, type ConnectionId } from "./api";
import type { Quota, QuotaResult } from "./quota";

const REUSE_MS = 60_000;
const WAIT_MS = 20_000;
const legacyQuota = new Cache({ namespace: "quota" });

type Snapshot = { checked_at: number; result: string };

/** Use a transaction per account to share reads across Raycast workers, even when they start together. */
export async function requestQuota(
  connection: ConnectionId,
  account: string,
  force: boolean,
  fetchQuota: () => Promise<Quota>,
): Promise<QuotaResult> {
  const startedAt = Date.now();
  const key = `${connection}/${account}`;
  let previous: QuotaResult | null = null;
  try {
    if (connection !== connectionId()) throw new ConnectionChangedError();
    const directory = join(environment.supportPath, "quota-requests");
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(directory, `${createHash("sha256").update(key).digest("hex")}.sqlite`));
    try {
      const waited = await beginRequest(db);
      if (connection !== connectionId()) throw new ConnectionChangedError();
      db.exec("CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY, checked_at INTEGER, result TEXT)");
      const row = db.prepare("SELECT checked_at, result FROM snapshot WHERE id = 1").get() as Snapshot | undefined;
      if (row) {
        const result: QuotaResult = JSON.parse(row.result);
        previous = result;
        const age = Date.now() - row.checked_at;
        const completedDuringRequest = row.checked_at > startedAt || (waited && row.checked_at === startedAt);
        if (age >= 0 && (completedDuringRequest || (!force && age < REUSE_MS))) return result;
      } else {
        previous = readLegacyQuota(key);
      }

      let result: QuotaResult;
      try {
        result = { quota: await fetchQuota(), fetchedAt: Date.now(), error: null };
      } catch (error) {
        result = failedQuota(previous, error);
      }
      // Save failed attempts too, so another automatic caller cannot immediately retry the same account.
      db.prepare("INSERT OR REPLACE INTO snapshot (id, checked_at, result) VALUES (1, ?, ?)").run(
        Date.now(),
        JSON.stringify(result),
      );
      db.exec("COMMIT");
      return result;
    } finally {
      // SQLite releases the lock on close, including when a worker is stopped mid-refresh.
      db.close();
    }
  } catch (error) {
    return failedQuota(previous ?? readLegacyQuota(key), error);
  }
}

async function beginRequest(db: DatabaseSync): Promise<boolean> {
  const deadline = performance.now() + WAIT_MS;
  let waited = false;
  for (;;) {
    try {
      db.exec("BEGIN IMMEDIATE");
      return waited;
    } catch (error) {
      // SQLITE_BUSY means the other connection holds the write lock. Yield while it fetches.
      if (!(error && typeof error === "object" && "errcode" in error && error.errcode === 5)) throw error;
      if (performance.now() >= deadline) throw new Error("Quota refresh is still running");
      waited = true;
      await setTimeout(50);
    }
  }
}

function failedQuota(previous: QuotaResult | null, error: unknown): QuotaResult {
  const message = error instanceof Error ? error.message : String(error);
  return { quota: previous?.quota ?? null, fetchedAt: previous?.fetchedAt ?? null, error: message };
}

function readLegacyQuota(key: string): QuotaResult | null {
  const cached = legacyQuota.get(key);
  try {
    return cached ? JSON.parse(cached) : null;
  } catch {
    return null;
  }
}
