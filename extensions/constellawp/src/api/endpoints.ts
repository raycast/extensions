// One function per API route. The contract is `openapi/v1.yaml` in
// constellawp-saas; keep the names of its operationIds where they fit.

import { getPage, request, type ApiConnection, type Page } from "./client";
import type {
  Backup,
  ExtensionRow,
  Inventory,
  Job,
  JobAccepted,
  JobFilters,
  Me,
  Overview,
  Site,
  SiteFilters,
  SiteRefreshed,
  SiteUpdates,
  UpdateRequest,
  UpdatesAccepted,
  Vulnerability,
  VulnerabilitySeverity,
} from "./types";

const site = (siteId: string) => `/sites/${encodeURIComponent(siteId)}`;

// ── Reads ────────────────────────────────────────────────────────────────

/** Validate the token and read who it belongs to. */
export function getMe(connection: ApiConnection, signal?: AbortSignal): Promise<Me> {
  return request<Me>(connection, "GET", "/me", { signal });
}

/** The state of the fleet in one call. */
export function getOverview(connection: ApiConnection, signal?: AbortSignal): Promise<Overview> {
  return request<Overview>(connection, "GET", "/overview", { signal });
}

/** Every site the token reaches, by name. The route is not paginated. */
export async function getSites(
  connection: ApiConnection,
  filters?: SiteFilters,
  signal?: AbortSignal,
): Promise<Site[]> {
  const query = Object.fromEntries(
    Object.entries(filters ?? {}).map(([key, value]) => [key, typeof value === "boolean" ? Number(value) : value]),
  );
  const body = await request<{ data: Site[] }>(connection, "GET", "/sites", { signal, query });
  return body.data ?? [];
}

export async function getSite(connection: ApiConnection, siteId: string, signal?: AbortSignal): Promise<Site> {
  const body = await request<{ data: Site }>(connection, "GET", site(siteId), { signal });
  return body.data;
}

/** What waits to be updated, with the last full backup and whether one can be taken. */
export function getSiteUpdates(connection: ApiConnection, siteId: string, signal?: AbortSignal): Promise<SiteUpdates> {
  return request<SiteUpdates>(connection, "GET", `${site(siteId)}/updates`, { signal });
}

/** Every plugin and theme on the site, active or not. */
export function getSiteInventory(connection: ApiConnection, siteId: string, signal?: AbortSignal): Promise<Inventory> {
  return request<Inventory>(connection, "GET", `${site(siteId)}/inventory`, { signal });
}

/** Every site where a plugin (or a theme) is installed, and whether it is up to date. */
export async function getExtensionSites(
  connection: ApiConnection,
  extension: { plugin: string } | { theme: string },
  signal?: AbortSignal,
): Promise<ExtensionRow[]> {
  const body = await request<{ data: ExtensionRow[] }>(connection, "GET", "/updates", { signal, query: extension });
  return body.data ?? [];
}

export const BACKUPS_PER_PAGE = 25;

/**
 * One page of a site's backups, newest first. Pass the `next` of the previous
 * page to read the following one.
 */
export function getBackupsPage(
  connection: ApiConnection,
  siteId: string,
  next?: string | null,
  signal?: AbortSignal,
): Promise<Page<Backup>> {
  return getPage<Backup>(connection, next ?? `${site(siteId)}/backups`, {
    signal,
    query: { per_page: BACKUPS_PER_PAGE },
  });
}

/** One page of jobs, newest first. */
export function getJobsPage(
  connection: ApiConnection,
  filters?: JobFilters & { per_page?: number },
  next?: string | null,
  signal?: AbortSignal,
): Promise<Page<Job>> {
  return getPage<Job>(connection, next ?? "/jobs", { signal, query: { ...filters } });
}

export async function getJob(connection: ApiConnection, jobId: string, signal?: AbortSignal): Promise<Job> {
  const body = await request<{ data: Job }>(connection, "GET", `/jobs/${encodeURIComponent(jobId)}`, { signal });
  return body.data;
}

export interface VulnerabilityFilters {
  status?: "open" | "resolved";
  severity?: VulnerabilitySeverity;
  per_page?: number;
}

/** One page of findings across the fleet (or one site), newest first. Open ones by default. */
export function getVulnerabilitiesPage(
  connection: ApiConnection,
  filters?: VulnerabilityFilters & { site?: string },
  next?: string | null,
  signal?: AbortSignal,
): Promise<Page<Vulnerability>> {
  const { site: siteId, ...query } = filters ?? {};
  const path = siteId ? `${site(siteId)}/vulnerabilities` : "/vulnerabilities";
  return getPage<Vulnerability>(connection, next ?? path, { signal, query });
}

// ── Actions ──────────────────────────────────────────────────────────────
// Each takes the Idempotency-Key of the user's gesture: sent again with the
// same key, the request gets its first answer back.

/** Take a full backup. */
export function createBackup(
  connection: ApiConnection,
  siteId: string,
  idempotencyKey: string,
  description?: string,
): Promise<JobAccepted> {
  return request<JobAccepted>(connection, "POST", `${site(siteId)}/backups`, {
    idempotencyKey,
    body: description ? { description } : {},
  });
}

/** Run updates. `backup_first` is required: ask the person. */
export function runUpdates(
  connection: ApiConnection,
  siteId: string,
  idempotencyKey: string,
  body: UpdateRequest,
): Promise<UpdatesAccepted> {
  return request<UpdatesAccepted>(connection, "POST", `${site(siteId)}/updates`, { idempotencyKey, body });
}

/** Update the ConstellaWP agent on the site. */
export function updateAgent(connection: ApiConnection, siteId: string, idempotencyKey: string): Promise<JobAccepted> {
  return request<JobAccepted>(connection, "POST", `${site(siteId)}/agent-update`, { idempotencyKey, body: {} });
}

/** Ask the site how it is now; with `inventory`, also start an inventory sync. */
export function refreshSite(
  connection: ApiConnection,
  siteId: string,
  idempotencyKey: string,
  inventory = true,
): Promise<SiteRefreshed> {
  return request<SiteRefreshed>(connection, "POST", `${site(siteId)}/refresh`, {
    idempotencyKey,
    body: { inventory },
  });
}

/** Start a failed job again. */
export function retryJob(connection: ApiConnection, jobId: string, idempotencyKey: string): Promise<JobAccepted> {
  return request<JobAccepted>(connection, "POST", `/jobs/${encodeURIComponent(jobId)}/retry`, {
    idempotencyKey,
    body: {},
  });
}
