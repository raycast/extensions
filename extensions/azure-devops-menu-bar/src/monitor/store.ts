import { createHmac, randomBytes } from "node:crypto";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { GroupCache, Stored } from "./types.ts";

export const storeFile = "monitor-v1.sqlite";

export class Store {
  readonly #db: DatabaseSync;
  #transaction = false;

  constructor(folder: string, { readOnly = false } = {}) {
    const path = join(folder, storeFile);
    if (!readOnly) {
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      closeSync(openSync(path, "a", 0o600));
    }
    this.#db = new DatabaseSync(path, { readOnly });
    if (readOnly) return;
    try {
      this.#db.exec(`
        PRAGMA busy_timeout=0;
        CREATE TABLE IF NOT EXISTS snapshots (scope TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS auth (tag TEXT PRIMARY KEY, scope TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS memberships (scope TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS seen (scope TEXT NOT NULL, fingerprint TEXT NOT NULL, PRIMARY KEY(scope, fingerprint));
        CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
      `);
    } catch (error) {
      this.#db.close();
      throw error;
    }
  }

  close() {
    try {
      if (this.#transaction) this.finish(false);
    } finally {
      this.#db.close();
      this.#transaction = false;
    }
  }

  get inTransaction() {
    return this.#transaction;
  }

  begin() {
    this.#db.exec("BEGIN IMMEDIATE");
    this.#transaction = true;
  }

  finish(commit: boolean) {
    this.#db.exec(commit ? "COMMIT" : "ROLLBACK");
    this.#transaction = false;
  }

  startRefresh() {
    this.#db.exec("SAVEPOINT refresh_data");
  }

  rejectCredential(tag: string) {
    this.#db.exec("ROLLBACK TO SAVEPOINT refresh_data");
    this.#db.prepare("DELETE FROM auth WHERE tag = ?").run(tag);
  }

  authTag(scope: string, pat: string, create = true) {
    const existing = this.#db.prepare("SELECT value FROM settings WHERE name = 'binding'").get();
    if (!existing && !create) return undefined;
    const key = typeof existing?.value === "string" ? existing.value : randomBytes(32).toString("hex");
    if (!existing) this.#db.prepare("INSERT INTO settings VALUES ('binding', ?)").run(key);
    return createHmac("sha256", Buffer.from(key, "hex"))
      .update(JSON.stringify([scope, pat]))
      .digest("hex");
  }

  #read<T>(table: "snapshots" | "memberships", key: string): T | undefined {
    const row = this.#db.prepare(`SELECT data FROM ${table} WHERE scope = ?`).get(key);
    return typeof row?.data === "string" ? (JSON.parse(row.data) as T) : undefined;
  }

  cached(tag: string) {
    const row = this.#db
      .prepare("SELECT snapshots.data FROM auth JOIN snapshots ON snapshots.scope = auth.scope WHERE auth.tag = ?")
      .get(tag);
    return typeof row?.data === "string" ? (JSON.parse(row.data) as Stored) : undefined;
  }

  updateCached(tag: string, value: Stored) {
    this.#db
      .prepare("UPDATE snapshots SET data = ? WHERE scope = (SELECT scope FROM auth WHERE tag = ?)")
      .run(JSON.stringify(value), tag);
  }

  snapshot(scope: string) {
    return this.#read<Stored>("snapshots", scope);
  }

  groups(scope: string) {
    return this.#read<GroupCache>("memberships", scope);
  }

  saveGroups(scope: string, value: GroupCache) {
    this.#db.prepare("INSERT OR REPLACE INTO memberships VALUES (?, ?)").run(scope, JSON.stringify(value));
  }

  save(scope: string, tag: string, value: Stored) {
    this.#db.prepare("INSERT OR REPLACE INTO snapshots VALUES (?, ?)").run(scope, JSON.stringify(value));
    this.#db.prepare("INSERT OR REPLACE INTO auth VALUES (?, ?)").run(tag, scope);
  }

  remember(scope: string, fingerprint: string) {
    return Number(this.#db.prepare("INSERT OR IGNORE INTO seen VALUES (?, ?)").run(scope, fingerprint).changes) === 1;
  }
}

export const busy = (error: unknown) =>
  error instanceof Error &&
  "errcode" in error &&
  typeof error.errcode === "number" &&
  [5, 6].includes(error.errcode & 0xff);
