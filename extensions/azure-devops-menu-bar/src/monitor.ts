import { statSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Azure, ApiError, joinReads, mapBounded, RequestPool } from "./azure/http.ts";
import { needsReview, requiredChecksUnavailable, reviews, withRequiredChecks } from "./azure/reviews.ts";
import { currentUser, memberships, normalizeId, type Memberships } from "./azure/identity.ts";
import { pipelines } from "./azure/pipelines.ts";
import { pipelineActivityVersion } from "./pipeline-state.ts";
import { configure, digest, type Prefs, UserError } from "./config.ts";
import { expireNewReviews, observeNewReviews } from "./monitor/badges.ts";
import { transitions } from "./monitor/events.ts";
import { busy, Store, storeFile } from "./monitor/store.ts";
import type { Result, Snapshot } from "./monitor/types.ts";

export { expireNewReviews } from "./monitor/badges.ts";
export { eventsIn, transitions } from "./monitor/events.ts";
export { Store } from "./monitor/store.ts";
export type { Result, Snapshot } from "./monitor/types.ts";

const approvalQueueVersion = 2;
// Allow an in-flight refresh to exhaust its Azure request and required-check budgets.
const refreshLockWaitMs = 110_000;

function visibleSnapshot(snapshot: Snapshot | undefined, now = Date.now()) {
  if (snapshot) snapshot = expireNewReviews(snapshot, now);
  if (!snapshot || snapshot.approvalQueueVersion === approvalQueueVersion) return snapshot;
  return {
    ...snapshot,
    reviews: snapshot.reviews.filter(needsReview),
    rows: snapshot.rows.filter((row) => row.state !== "Approval Requested"),
  };
}

export function readCachedSnapshot(folder: string, prefs: Prefs, now = Date.now()): Result {
  let store: Store | undefined;
  try {
    const { pat, snapshotScope } = configure(prefs);
    if (!statSync(join(folder, storeFile), { throwIfNoEntry: false })) return {};
    store = new Store(folder, { readOnly: true });
    const tag = store.authTag(snapshotScope, pat, false);
    return { snapshot: visibleSnapshot(tag ? store.cached(tag)?.snapshot : undefined, now) };
  } catch (error) {
    return { problem: error instanceof UserError ? error.message : "Local monitor state could not be read." };
  } finally {
    store?.close();
  }
}

export async function acknowledgeNewReviews(
  folder: string,
  prefs: Prefs,
  key?: string,
  clock = Date.now,
): Promise<Result> {
  let store: Store | undefined;
  try {
    const { pat, snapshotScope } = configure(prefs);
    if (!statSync(join(folder, storeFile), { throwIfNoEntry: false })) return {};
    const deadline = performance.now() + refreshLockWaitMs;
    for (;;) {
      try {
        store ??= new Store(folder);
        store.begin();
        break;
      } catch (error) {
        if (!busy(error) || performance.now() >= deadline) throw error;
        await delay(250);
      }
    }
    const tag = store.authTag(snapshotScope, pat, false);
    const cached = tag ? store.cached(tag) : undefined;
    if (!tag || !cached) return {};
    const now = clock();
    const snapshot =
      key === undefined
        ? observeNewReviews(cached.snapshot, now)
        : expireNewReviews(
            { ...cached.snapshot, newReviewKeys: cached.snapshot.newReviewKeys?.filter((value) => value !== key) },
            now,
          );
    store.updateCached(tag, { ...cached, snapshot });
    store.finish(true);
    return { snapshot: visibleSnapshot(snapshot, now) };
  } catch (error) {
    return {
      problem:
        error instanceof UserError ? error.message : "Could not save NEW pull request badges. Try again shortly.",
    };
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
    reuseOverlappingRefresh?: boolean;
    reuseOverlappingRefreshSince?: number;
    observeNewReviews?: boolean;
  } = {},
): Promise<Result> {
  let store: Store | undefined;
  let fallback: Snapshot | undefined;
  let tag: string | undefined;
  const clock = options.clock ?? Date.now;
  try {
    const { pat, ...config } = configure(prefs);
    let waitingSince: number | undefined;
    let retryUntil = 0;
    for (;;) {
      try {
        store ??= new Store(folder);
        store.begin();
        break;
      } catch (error) {
        if (!busy(error)) throw error;
        if (waitingSince === undefined) {
          waitingSince = clock();
          retryUntil = performance.now() + refreshLockWaitMs;
          fallback = readCachedSnapshot(folder, prefs, clock()).snapshot;
          options.onCached?.(fallback);
        }
        if (performance.now() >= retryUntil) {
          return {
            snapshot: readCachedSnapshot(folder, prefs, clock()).snapshot,
            problem: "The other refresh did not finish in time. Try again shortly.",
          };
        }
        await delay(250);
      }
    }
    tag = store.authTag(config.snapshotScope, pat);
    if (!tag) throw new UserError("Could not establish the local credential binding.");
    const cached = store.cached(tag);
    fallback = visibleSnapshot(cached?.snapshot, clock());
    const start = clock();
    const elapsed = start - (cached?.refreshStarted ?? cached?.snapshot.updated ?? 0);
    const overlapSince = options.reuseOverlappingRefreshSince ?? waitingSince;
    if (
      cached?.includesApprovedReviews &&
      cached.snapshot.activityVersion === pipelineActivityVersion &&
      cached.snapshot.approvalQueueVersion === approvalQueueVersion &&
      cached.snapshot.reviews.every((pr) => pr.requiredChecks !== undefined) &&
      ((scheduled && elapsed >= 0 && elapsed < config.refreshMs) ||
        (options.reuseOverlappingRefresh && overlapSince !== undefined && cached.snapshot.updated >= overlapSince))
    ) {
      if (options.observeNewReviews) {
        const snapshot = observeNewReviews(cached.snapshot, clock());
        store.updateCached(tag, { ...cached, snapshot });
        store.finish(true);
        return { snapshot: visibleSnapshot(snapshot, clock()) };
      }
      return { snapshot: fallback };
    }
    options.onCached?.(fallback);
    store.startRefresh();
    const requests = new RequestPool();
    const api = new Azure(config, pat, { fetch: options.fetch, requests });
    const authenticated = await currentUser(api);
    const userKey = digest(JSON.stringify([config.platform, config.hosts.core, normalizeId(authenticated.id)]));
    const scope = digest(JSON.stringify([config.scope, userKey]));
    const snapshotKey = digest(JSON.stringify([config.snapshotScope, userKey]));
    const prior = store.snapshot(snapshotKey);
    fallback = cached ? visibleSnapshot(prior?.snapshot, clock()) : undefined;
    const cachedGroups = store.groups(userKey);
    let groupData: Memberships;
    if (cachedGroups && cached && cachedGroups.expires > start && cachedGroups.expires - start <= 30 * 60_000) {
      groupData = cachedGroups.value;
    } else {
      groupData = await memberships(api, authenticated);
      store.saveGroups(userKey, { expires: start + 30 * 60_000, value: groupData });
    }
    const sinceProbe = start - (prior?.releaseProbe ?? 0);
    const skipRelease = Boolean(
      scheduled && cached && prior?.snapshot.release === "unavailable" && sinceProbe >= 0 && sinceProbe < 86_400_000,
    );
    const loadReviews = async () => {
      const [mainReviews, extraReviews] = await joinReads(
        reviews(api, groupData),
        mapBounded(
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
        ),
      );
      const reviewData = new Map(mainReviews.map((pr) => [pr.key, pr]));
      for (const { rows } of extraReviews) {
        for (const pr of rows) if (!reviewData.has(pr.key)) reviewData.set(pr.key, pr);
      }
      const checksDeadline = AbortSignal.timeout(12_000);
      const reviewRows = await withRequiredChecks(
        new Azure(config, pat, { fetch: options.fetch, signal: checksDeadline, requests }),
        [...reviewData.values()],
        checksDeadline,
      );
      return { reviewRows, extraReviews };
    };
    const [{ reviewRows, extraReviews }, pipelineData] = await joinReads(
      loadReviews(),
      pipelines(api, start, skipRelease, groupData),
    );
    const before = cached ? prior?.snapshot : undefined;
    const knownReviews = before ? new Set(before.reviews.map(({ key }) => key)) : undefined;
    const pendingReviews = new Set(before ? expireNewReviews(before, clock()).newReviewKeys : []);
    const newReviewKeys = knownReviews
      ? reviewRows.map(({ key }) => key).filter((key) => pendingReviews.has(key) || !knownReviews.has(key))
      : [];
    let snapshot: Snapshot = {
      ...pipelineData,
      notes: [
        ...pipelineData.notes,
        ...extraReviews.flatMap(({ note }) => (note ? [note] : [])),
        ...(reviewRows.some((pr) => pr.requiredChecks === "unavailable") ? [requiredChecksUnavailable] : []),
      ],
      updated: clock(),
      reviews: reviewRows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
      ...(newReviewKeys.length && { newReviewKeys }),
      ...(newReviewKeys.length && {
        newReviewExpires: Object.fromEntries(
          newReviewKeys.flatMap((key) =>
            before?.newReviewExpires?.[key] ? [[key, before.newReviewExpires[key]]] : [],
          ),
        ),
      }),
      projectUrl: config.projectRoot,
      approvalQueueVersion,
    };
    if (options.observeNewReviews) snapshot = observeNewReviews(snapshot, clock());
    const events = transitions(
      before,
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
    store.finish(true);
    return { snapshot, events };
  } catch (error) {
    if (busy(error)) return { snapshot: fallback, problem: "Local monitor state is busy. Try again shortly." };
    if (error instanceof ApiError && [401, 403].includes(error.status)) {
      fallback = undefined;
      // Revoke cache access without committing other partial refresh writes.
      if (store?.inTransaction && tag) {
        store.rejectCredential(tag);
        store.finish(true);
      }
    }
    return {
      snapshot: fallback,
      problem: error instanceof UserError ? error.message : "Local monitor state could not be read or saved.",
    };
  } finally {
    store?.close();
  }
}
