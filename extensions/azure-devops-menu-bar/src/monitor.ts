import { createHmac, randomBytes } from "node:crypto";
import { closeSync, mkdirSync, openSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { Azure, ApiError, mapBounded } from "./azure/http.ts";
import {
  currentUser,
  memberships,
  needsReview,
  normalizeId,
  requiredChecksUnavailable,
  reviews,
  withRequiredChecks,
  type Memberships,
  type Review,
} from "./azure/reviews.ts";
import { pipelines, requestSignature, type PipelineData } from "./azure/pipelines.ts";
import { configure, digest, type EventKind, type Prefs, UserError } from "./config.ts";

const approvalQueueVersion = 2;

export interface Snapshot extends PipelineData {
  updated: number;
  reviews: Review[];
  projectUrl: string;
  approvalQueueVersion?: number;
}

interface Event {
  fingerprint: string;
  kind: EventKind;
  source?: "approvals" | "release";
  finishedAt?: string;
}

export interface Result {
  snapshot?: Snapshot;
  problem?: string;
  events?: Event[];
}

export function eventsIn(snapshot: Snapshot): Event[] {
  return [
    ...snapshot.reviews.filter(needsReview).flatMap((pr) =>
      pr.assignments.map((a) => ({
        kind: a.kind,
        fingerprint: digest(JSON.stringify([a.kind, pr.key, a.key])),
      })),
    ),
    ...snapshot.rows.flatMap((row): Event[] =>
      row.event
        ? [
            {
              kind: row.event,
              fingerprint: requestSignature(row),
              source: row.key.startsWith("approval:")
                ? "approvals"
                : /^(classic-|release:)/u.test(row.key)
                  ? "release"
                  : undefined,
              finishedAt: ["failed", "succeeded", "canceled"].includes(row.event) ? row.finishedAt : undefined,
            },
          ]
        : [],
    ),
  ];
}

export function transitions(
  before: Snapshot | undefined,
  after: Snapshot,
  remember: (fingerprint: string) => boolean,
  enabled: Record<EventKind, boolean>,
) {
  const prior = new Set(before ? eventsIn(before).map((event) => event.fingerprint) : []);
  return eventsIn(after).filter((event) => {
    const isNew = remember(event.fingerprint);
    if (!isNew || !before || prior.has(event.fingerprint) || !enabled[event.kind]) return false;
    if (event.source && before[event.source] !== "available") return false;
    if (event.finishedAt && Date.parse(event.finishedAt) < before.updated - 120_000) return false;
    return true;
  });
}

interface Stored {
  snapshot: Snapshot;
  releaseProbe: number;
  includesApprovedReviews?: true;
  refreshStarted?: number;
}

interface GroupCache {
  expires: number;
  value: Memberships;
}

const storeFile = "monitor-v1.sqlite";
// Allow an in-flight refresh to exhaust its Azure request and required-check budgets.
const refreshLockWaitMs = 110_000;

export class Store {
  readonly #db: DatabaseSync;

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
    this.#db.close();
  }

  begin() {
    this.#db.exec("BEGIN IMMEDIATE");
  }

  finish(commit: boolean) {
    this.#db.exec(commit ? "COMMIT" : "ROLLBACK");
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

  savedPrProjects(tag: string) {
    const row = this.#db.prepare("SELECT value FROM settings WHERE name = ?").get(`pr-projects:${tag}`);
    return typeof row?.value === "string" ? row.value : undefined;
  }

  savePrProjects(tag: string, projects: string[]) {
    this.#db.prepare("INSERT OR REPLACE INTO settings VALUES (?, ?)").run(`pr-projects:${tag}`, projects.join(","));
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

const busy = (error: unknown) =>
  error instanceof Error &&
  "errcode" in error &&
  typeof error.errcode === "number" &&
  [5, 6].includes(error.errcode & 0xff);

function visibleSnapshot(snapshot: Snapshot | undefined) {
  if (!snapshot || snapshot.approvalQueueVersion === approvalQueueVersion) return snapshot;
  return {
    ...snapshot,
    reviews: snapshot.reviews.filter(needsReview),
    rows: snapshot.rows.filter((row) => row.state !== "Approval Requested"),
  };
}

type PreferenceSource = "view" | "menu";

function resolveConfig(prefs: Prefs, config: ReturnType<typeof configure>, store: Store, source?: PreferenceSource) {
  // Raycast can launch the menu with older preferences than its view commands.
  if (source !== "menu") return config;
  const tag = store.authTag(config.scope, config.pat, false);
  const saved = tag ? store.savedPrProjects(tag) : undefined;
  return saved === undefined ? config : configure({ ...prefs, prOnlyProjects: saved });
}

export function readCachedSnapshot(folder: string, prefs: Prefs, source?: PreferenceSource): Result {
  let store: Store | undefined;
  try {
    const config = configure(prefs);
    if (!statSync(join(folder, storeFile), { throwIfNoEntry: false })) return {};
    store = new Store(folder, { readOnly: true });
    const { pat, snapshotScope } = resolveConfig(prefs, config, store, source);
    const tag = store.authTag(snapshotScope, pat, false);
    return { snapshot: visibleSnapshot(tag ? store.cached(tag)?.snapshot : undefined) };
  } catch (error) {
    return { problem: error instanceof UserError ? error.message : "Local monitor state could not be read." };
  } finally {
    store?.close();
  }
}

export async function refresh(
  folder: string,
  prefs: Prefs,
  scheduled: boolean,
  options: {
    fetch?: typeof fetch;
    clock?: () => number;
    onCached?: (snapshot: Snapshot | undefined) => void;
    preferenceSource?: PreferenceSource;
  } = {},
): Promise<Result> {
  let store: Store | undefined;
  let transaction = false;
  let fallback: Snapshot | undefined;
  let tag: string | undefined;
  const clock = options.clock ?? Date.now;
  try {
    const initialConfig = configure(prefs);
    let waitingSince: number | undefined;
    let retryUntil = 0;
    for (;;) {
      try {
        store ??= new Store(folder);
        store.begin();
        transaction = true;
        break;
      } catch (error) {
        if (!busy(error)) throw error;
        if (waitingSince === undefined) {
          waitingSince = clock();
          retryUntil = performance.now() + refreshLockWaitMs;
          fallback = readCachedSnapshot(folder, prefs, options.preferenceSource).snapshot;
          options.onCached?.(fallback);
        }
        if (performance.now() >= retryUntil) {
          return {
            snapshot: readCachedSnapshot(folder, prefs, options.preferenceSource).snapshot,
            problem: "The other refresh did not finish in time. Try again shortly.",
          };
        }
        await delay(250);
      }
    }
    const { pat, ...config } = resolveConfig(prefs, initialConfig, store, options.preferenceSource);
    tag = store.authTag(config.snapshotScope, pat);
    if (!tag) throw new UserError("Could not establish the local credential binding.");
    const cached = store.cached(tag);
    fallback = visibleSnapshot(cached?.snapshot);
    const start = clock();
    const elapsed = start - (cached?.refreshStarted ?? cached?.snapshot.updated ?? 0);
    if (
      cached?.includesApprovedReviews &&
      cached.snapshot.approvalQueueVersion === approvalQueueVersion &&
      cached.snapshot.reviews.every((pr) => pr.requiredChecks !== undefined) &&
      ((scheduled && elapsed >= 0 && elapsed < config.refreshMs) ||
        (options.preferenceSource === "menu" && waitingSince !== undefined && cached.snapshot.updated >= waitingSince))
    )
      return { snapshot: cached.snapshot };
    options.onCached?.(fallback);
    store.startRefresh();
    const api = new Azure(config, pat, options);
    const authenticated = await currentUser(api);
    const userKey = digest(JSON.stringify([config.platform, config.hosts.core, normalizeId(authenticated.id)]));
    const scope = digest(JSON.stringify([config.scope, userKey]));
    const snapshotKey = digest(JSON.stringify([config.snapshotScope, userKey]));
    const prior = store.snapshot(snapshotKey);
    fallback = cached ? visibleSnapshot(prior?.snapshot) : undefined;
    const cachedGroups = store.groups(userKey);
    let groupData: Memberships;
    if (cachedGroups && cached && cachedGroups.expires > start && cachedGroups.expires - start <= 30 * 60_000) {
      groupData = cachedGroups.value;
    } else {
      groupData = await memberships(api, authenticated);
      store.saveGroups(userKey, { expires: start + 30 * 60_000, value: groupData });
    }
    const mainReviews = await reviews(api, groupData);
    const extraReviews = await mapBounded(
      config.prOnlyProjects,
      async (project) => {
        try {
          return { rows: await reviews(api, groupData, project) };
        } catch (error) {
          if (error instanceof ApiError && [403, 404].includes(error.status)) {
            return {
              rows: [],
              note: `PR-only project "${project}" is unavailable (HTTP ${error.status}). Check its name and access.`,
            };
          }
          throw error;
        }
      },
      2,
    );
    const reviewData = new Map(mainReviews.map((pr) => [pr.key, pr]));
    for (const { rows } of extraReviews) {
      for (const pr of rows) if (!reviewData.has(pr.key)) reviewData.set(pr.key, pr);
    }
    const sinceProbe = start - (prior?.releaseProbe ?? 0);
    const skipRelease = Boolean(
      scheduled && cached && prior?.snapshot.release === "unavailable" && sinceProbe >= 0 && sinceProbe < 86_400_000,
    );
    const pipelineData = await pipelines(api, start, skipRelease, groupData);
    const checksDeadline = AbortSignal.timeout(12_000);
    const reviewRows = await withRequiredChecks(
      new Azure(config, pat, { fetch: options.fetch, signal: checksDeadline }),
      [...reviewData.values()],
      checksDeadline,
    );
    const snapshot: Snapshot = {
      ...pipelineData,
      notes: [
        ...pipelineData.notes,
        ...extraReviews.flatMap(({ note }) => (note ? [note] : [])),
        ...(reviewRows.some((pr) => pr.requiredChecks === "unavailable") ? [requiredChecksUnavailable] : []),
      ],
      updated: clock(),
      reviews: reviewRows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
      projectUrl: config.projectRoot,
      approvalQueueVersion,
    };
    const connectionUnchanged = cached !== undefined;
    const events = transitions(
      connectionUnchanged ? prior?.snapshot : undefined,
      snapshot,
      (fingerprint) => store!.remember(scope, fingerprint),
      config.notifications,
    );
    store.save(snapshotKey, tag, {
      snapshot,
      releaseProbe: skipRelease ? (prior?.releaseProbe ?? start) : start,
      includesApprovedReviews: true,
      refreshStarted: start,
    });
    if (options.preferenceSource === "view") {
      const sharedTag = store.authTag(config.scope, pat, false);
      if (sharedTag) store.savePrProjects(sharedTag, config.prOnlyProjects);
    }
    store.finish(true);
    transaction = false;
    return { snapshot, events };
  } catch (error) {
    if (busy(error)) return { snapshot: fallback, problem: "Local monitor state is busy. Try again shortly." };
    if (error instanceof ApiError && [401, 403].includes(error.status)) {
      fallback = undefined;
      // Revoke cache access without committing other partial refresh writes.
      if (store && transaction && tag) {
        store.rejectCredential(tag);
        store.finish(true);
        transaction = false;
      }
    }
    return {
      snapshot: fallback,
      problem: error instanceof UserError ? error.message : "Local monitor state could not be read or saved.",
    };
  } finally {
    if (store) {
      try {
        if (transaction) store.finish(false);
      } finally {
        store.close();
      }
    }
  }
}
