// Raycast glue shared by every Composer view: scope, preferences, clients, data hooks, state icons.

import { Cache, Color, Icon, Image, getPreferenceValues } from "@raycast/api";
import { useCachedPromise, withCache } from "@raycast/utils";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { CacheManager } from "../../../utils/CacheManager";
import { detectGcloudPath } from "../../../utils/gcloudDetect";
import { GCP_REGIONS } from "../../../utils/regions";
import { AirflowClient } from "./airflow";
import { environmentTier, listEnvironments, mapLimit } from "./composer";
import { TokenProvider, gcloudTokenProvider } from "./gcloud";
import { hoursAgoIso } from "./format";
import { ApiError, ComposerEnvironment, DagRunsBatchQuery, EnvironmentListing } from "./types";

export function prefs(): Preferences {
  return getPreferenceValues<Preferences>();
}

// The hub passes the selected project and the gcloud path it resolved; standalone commands fall
// back to the hub's last selected project and the same auto-detection the hub uses.
const scope: { projectId?: string; gcloudPath?: string } = {};
const listeners = new Set<() => void>();

export function setComposerScope(next: { projectId?: string; gcloudPath?: string }): void {
  if (next.gcloudPath) scope.gcloudPath = next.gcloudPath;
  if (next.projectId && next.projectId !== scope.projectId) {
    scope.projectId = next.projectId;
    listeners.forEach((l) => l());
  }
}

/**
 * Apply a project handed in by a parent (the hub, a saved link) once per distinct value. Re-applying it
 * on every render would undo a project switch made inside Composer.
 */
export function useProjectProp(projectId?: string, gcloudPath?: string): void {
  const applied = useRef<string | undefined>(undefined);
  // A ref, not a render-local flag: if React replays or discards the render that changed the scope, the
  // committed render still notifies.
  const pendingNotify = useRef(false);
  if (gcloudPath) scope.gcloudPath = gcloudPath;
  // Update the scope during render, so this view and its children fetch against the new project from
  // the start, but notify other mounted views only after render: React forbids updating one component
  // while another renders.
  if (projectId && applied.current !== projectId) {
    applied.current = projectId;
    if (projectId !== scope.projectId) pendingNotify.current = true;
    scope.projectId = projectId;
  }
  useEffect(() => {
    if (!pendingNotify.current) return;
    pendingNotify.current = false;
    listeners.forEach((l) => l());
  });
}

let detectedPath: Promise<string> | undefined;
export function resolveGcloudPath(): Promise<string> {
  const configured = scope.gcloudPath || prefs().gcloudPath;
  if (configured) return Promise.resolve(configured);
  detectedPath ??= detectGcloudPath().then((p) => p || "gcloud");
  return detectedPath;
}

/** The project Composer views work in: the hub's selected project (kept in sync both ways). */
export function currentProject(): string | undefined {
  return scope.projectId ?? CacheManager.getSelectedProject()?.projectId;
}

/** Switch project from any Composer view; every open Composer view re-renders, and the hub follows. */
export function setCurrentProject(projectId: string): void {
  CacheManager.saveSelectedProject(projectId);
  setComposerScope({ projectId });
}

/**
 * An environment handed in by a parent view, or undefined once the user has switched to another
 * project, so views left on the navigation stack stop showing the old project's data.
 */
export function useEnvInScope<T extends { project: string }>(env: T | undefined): T | undefined {
  const projects = useComposerProjects();
  return env && (!projects.length || projects.includes(env.project)) ? env : undefined;
}

/** A project handed in by a parent view, or undefined once it is no longer current or pinned. */
export function useProjectInScope(project: string | undefined): string | undefined {
  const projects = useComposerProjects();
  return project && (!projects.length || projects.includes(project)) ? project : undefined;
}

/**
 * Per-environment results for the environments still in scope. useCachedPromise keeps the last
 * results when the scope changes (and when it empties, the fetch does not run at all).
 */
export function inScope<T extends { env: Pick<ComposerEnvironment, "airflowUri"> }>(
  data: T[] | undefined,
  envs: Pick<ComposerEnvironment, "airflowUri">[],
): T[] {
  const uris = new Set(envs.map((e) => e.airflowUri));
  return (data ?? []).filter((d) => uris.has(d.env.airflowUri));
}

// Pinned projects (the hub's Pin Project list) are browsed alongside the current project.
const pinListeners = new Set<() => void>();
// Read on every snapshot: the hub pins and unpins through CacheManager without notifying Composer.
const pinnedSnapshot = () => CacheManager.getPinnedProjects().join(",");

/** Pin or unpin a project for Composer (shared with the hub's pinned projects). */
export function togglePinnedProject(projectId: string): boolean {
  const { pinned } = CacheManager.togglePinnedProject(projectId);
  pinListeners.forEach((l) => l());
  return pinned;
}

/** Subscribe to pin changes made inside Composer (the hub keeps its own pinned list in state). */
export function onPinnedProjectsChange(listener: () => void): () => void {
  pinListeners.add(listener);
  return () => pinListeners.delete(listener);
}

export function usePinnedProjects(): string[] {
  const snapshot = useSyncExternalStore((cb) => {
    pinListeners.add(cb);
    return () => pinListeners.delete(cb);
  }, pinnedSnapshot);
  return snapshot ? snapshot.split(",") : [];
}

/** Projects Composer browses: the current project first, then pinned projects. */
export function composerProjects(current = currentProject(), pinned = CacheManager.getPinnedProjects()): string[] {
  return Array.from(new Set([...(current ? [current] : []), ...pinned]));
}

/** React hook for composerProjects (re-renders on project switch and pin changes). */
export function useComposerProjects(): string[] {
  const current = useCurrentProject();
  const pinned = usePinnedProjects();
  return composerProjects(current, pinned);
}

/** React hook for the current project (re-renders on switch). */
export function useCurrentProject(): string | undefined {
  return useSyncExternalStore((cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, currentProject);
}

export function projectList(): string[] {
  return composerProjects();
}

/**
 * Every region, default region first. The Composer API has no location wildcard and no locations
 * list, so a full scan is ~40 small requests per project (a few seconds, cached).
 */
export function locationList(): string[] {
  const first = prefs().defaultRegion;
  return Array.from(new Set([...(first ? [first] : []), ...GCP_REGIONS.map((r) => r.name)]));
}

// Regions where a full scan last found environments, per project. Lets frequent background work
// (the menu bar) skip the full scan; entries expire so new regions are picked up within a day.
const locationCache = new Cache({ namespace: "composer-locations" });
const LOCATIONS_TTL_MS = 24 * 60 * 60 * 1000;
export function rememberLocations(project: string, locations: string[]): void {
  locationCache.set(project, JSON.stringify({ at: Date.now(), locations: Array.from(new Set(locations)) }));
}
function readLocations(project: string): { at: number; locations: string[] } | undefined {
  try {
    const v = locationCache.get(project);
    const entry = v ? (JSON.parse(v) as { at?: unknown; locations?: unknown }) : undefined;
    return typeof entry?.at === "number" && Array.isArray(entry.locations)
      ? { at: entry.at, locations: entry.locations as string[] }
      : undefined;
  } catch {
    return undefined;
  }
}
export function knownLocations(project: string): string[] | undefined {
  const entry = readLocations(project);
  return entry && Date.now() - entry.at <= LOCATIONS_TTL_MS ? entry.locations : undefined;
}

const SCAN_TTL_MS = 60_000;

/** Full scan for a comma-joined project list, remembering where environments were found. */
async function scanUncached(key: string): Promise<EnvironmentListing> {
  const projects = key ? key.split(",") : [];
  await tokens().get(); // fail once (auth / gcloud missing) instead of once per region
  const raw = await listEnvironments(tokens(), projects, locationList(), { concurrency: 20 });
  projects.forEach((p) => {
    // Keep failed regions in scope so later scans retry them.
    const failed = raw.errors.filter((e) => e.project === p).map((e) => e.location);
    const found = raw.environments.filter((e) => e.project === p).map((e) => e.location);
    rememberLocations(p, [...found, ...failed]);
  });
  // Identical failures across regions (API disabled, no access) collapse into one row per project.
  const seen = new Map<string, EnvironmentListing["errors"][number]>();
  for (const e of raw.errors) {
    const k = `${e.project}|${e.message}`;
    const prev = seen.get(k);
    seen.set(k, prev ? { ...prev, location: "several regions" } : e);
  }
  return { environments: raw.environments, errors: [...seen.values()] };
}

// Drill-downs remount useEnvironments, so results are cached for a minute; failures are not cached.
const scanCached = withCache(scanUncached, { maxAge: SCAN_TTL_MS });
// withCache does not share a request that is still running, so concurrent mounts share it here.
const scansInFlight = new Map<string, Promise<EnvironmentListing>>();

/** Scan the given projects, shared and cached for a minute (pass force to bypass, e.g. on Refresh). */
export function scanEnvironments(projects: string[], force = false): Promise<EnvironmentListing> {
  const key = projects.join(",");
  if (force) clearScanCache();
  const running = scansInFlight.get(key);
  if (running) return running;
  const listing: Promise<EnvironmentListing> = scanCached(key).finally(() => {
    // A forced refresh may have registered a newer scan under this key: leave that one in place.
    if (scansInFlight.get(key) === listing) scansInFlight.delete(key);
  });
  scansInFlight.set(key, listing);
  return listing;
}

function clearScanCache(): void {
  scanCached.clearCache();
  scansInFlight.clear();
}

export const FAILURE_WINDOW_HOURS = 24;

/**
 * Filter for runs that failed in the last `hours`. Filtering on end time (not start time) keeps a run
 * that started before the window and failed inside it.
 */
export function recentFailuresQuery(hours: number): DagRunsBatchQuery {
  return { states: ["failed"], end_date_gte: hoursAgoIso(hours), order_by: "-end_date" };
}

export const LOG_TAIL_LINES = 400;

let tokenProvider: TokenProvider | undefined;
export function tokens(): TokenProvider {
  tokenProvider ??= gcloudTokenProvider(resolveGcloudPath);
  return tokenProvider;
}

const clients = new Map<string, AirflowClient>();
/** One AirflowClient per environment base URL (cheap; shares the token cache). */
export function clientFor(env: Pick<ComposerEnvironment, "airflowUri">): AirflowClient {
  let c = clients.get(env.airflowUri);
  if (!c) {
    c = new AirflowClient(env.airflowUri, tokens());
    clients.set(env.airflowUri, c);
  }
  return c;
}

/** Stable key for an environment (used for cache keys, dropdown values, React keys). */
export function envKey(env: Pick<ComposerEnvironment, "project" | "location" | "id">): string {
  return `${env.project}/${env.location}/${env.id}`;
}

const PROJECT_SCAN_CONCURRENCY = 3;

/**
 * Composer environments in the current and pinned projects (all regions). Each project is scanned
 * and cached on its own, so pinning a project does not rescan the others.
 */
export function useEnvironments() {
  const projects = useComposerProjects();
  const res = useCachedPromise(
    async (key: string): Promise<EnvironmentListing> => {
      // A few projects at a time: each project scan already queries up to ~20 regions in parallel.
      const listings = await mapLimit(key ? key.split(",") : [], PROJECT_SCAN_CONCURRENCY, (p) =>
        scanEnvironments([p]),
      );
      return {
        environments: listings.flatMap((l) => l.environments),
        errors: listings.flatMap((l) => l.errors),
      };
    },
    [projects.join(",")],
    { keepPreviousData: true },
  );
  // keepPreviousData keeps the last scan while the next one runs (or after it fails): show only the
  // environments and errors of projects that are still current or pinned.
  const data = useMemo(() => {
    if (!res.data) return undefined;
    const keep = new Set(projects);
    return {
      environments: res.data.environments.filter((e) => keep.has(e.project)),
      errors: res.data.errors.filter((e) => keep.has(e.project)),
    };
  }, [res.data, projects.join(",")]);
  return { ...res, data };
}

/** Refresh helper for views: bypass the scan memo, then revalidate. */
export function refreshEnvironments(revalidate: () => void): void {
  clearScanCache();
  revalidate();
}

/** Only RUNNING Airflow 2 environments with an Airflow URI can be queried. */
export function queryable(envs: ComposerEnvironment[] | undefined): ComposerEnvironment[] {
  return (envs ?? []).filter((e) => !unqueryableReason(e));
}

/** Why an environment cannot be browsed here, or undefined when it can. */
export function unqueryableReason(env: ComposerEnvironment): string | undefined {
  if (isAirflow3(env))
    return `${env.id} runs Airflow ${env.airflowVersion}; only Airflow 2.x (REST API v1) is supported.`;
  // Composer 1 puts the Airflow web server behind IAP, which does not accept the gcloud access token.
  if (/^composer-1[.-]/.test(env.imageVersion))
    return `${env.id} is a Composer 1 environment; only Composer 2 and 3 are supported.`;
  if (!env.airflowUri) return `${env.id} has no Airflow web server URI yet.`;
  if (env.state !== "RUNNING" && env.state !== "UPDATING") return `${env.id} is ${env.state}, not RUNNING.`;
  return undefined;
}

/** Airflow 3 replaced the /api/v1 REST API this client speaks; such environments are listed but not queried. */
export function isAirflow3(env: Pick<ComposerEnvironment, "airflowVersion">): boolean {
  return env.airflowVersion?.startsWith("3.") ?? false;
}

// ---- presentation helpers ---------------------------------------------------------------------

export function stateColor(state?: string | null): Color {
  switch (state) {
    case "success":
      return Color.Green;
    case "failed":
    case "upstream_failed":
      return Color.Red;
    case "running":
    case "restarting":
      return Color.Blue;
    case "queued":
    case "scheduled":
    case "deferred":
      return Color.Purple;
    case "up_for_retry":
    case "up_for_reschedule":
      return Color.Orange;
    case "skipped":
    case "removed":
      return Color.SecondaryText;
    default:
      return Color.SecondaryText;
  }
}

export function stateIcon(state?: string | null): Image.ImageLike {
  const tintColor = stateColor(state);
  switch (state) {
    case "success":
      return { source: Icon.CheckCircle, tintColor };
    case "failed":
      return { source: Icon.XMarkCircle, tintColor };
    case "upstream_failed":
      return { source: Icon.ExclamationMark, tintColor };
    case "running":
    case "restarting":
      return { source: Icon.CircleProgress50, tintColor };
    case "queued":
    case "scheduled":
      return { source: Icon.Clock, tintColor };
    case "deferred":
      return { source: Icon.Hourglass, tintColor };
    case "up_for_retry":
    case "up_for_reschedule":
      return { source: Icon.RotateClockwise, tintColor };
    case "skipped":
      return { source: Icon.ArrowRight, tintColor };
    default:
      return { source: Icon.Circle, tintColor };
  }
}

export function envStateColor(state: string): Color {
  if (state === "RUNNING") return Color.Green;
  if (state === "ERROR") return Color.Red;
  if (state === "UPDATING" || state === "CREATING") return Color.Orange;
  return Color.SecondaryText;
}

export function tierColor(env: Pick<ComposerEnvironment, "id" | "project">): Color {
  switch (environmentTier(env)) {
    case "prod":
      return Color.Red;
    case "stage":
      return Color.Orange;
    case "dev":
      return Color.Green;
    default:
      return Color.SecondaryText;
  }
}

export function tierLabel(env: Pick<ComposerEnvironment, "id" | "project">): string {
  return environmentTier(env);
}

/** Human error text, with an IAM hint for 403s. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}
