// Reads and actions used by the commands, for one account. Demo mode answers
// here, so src/api never knows about it.

import type { Account } from "./accounts";
import type { Page } from "./api/client";
import * as api from "./api/endpoints";
import type {
  Backup,
  ExtensionRow,
  Inventory,
  Job,
  JobAccepted,
  JobFilters,
  Overview,
  Site,
  SiteFilters,
  SiteRefreshed,
  SiteUpdates,
  UpdateRequest,
  UpdatesAccepted,
  Vulnerability,
} from "./api/types";
import { connectionFor } from "./connection";
import {
  isDemoMode,
  mockBackups,
  mockExtensionSites,
  mockInventory,
  mockJob,
  mockJobs,
  mockOverview,
  mockSites,
  mockSiteUpdates,
  mockStartJob,
  mockVulnerabilities,
} from "./mock-data";

// ── Sites as the screens expect them ─────────────────────────────────────

const STATE_FROM_STATUS: Record<string, Site["connection_state"]> = {
  active: "online",
  offline: "offline",
  disconnected: "disconnected",
  revoked: "revoked",
};

/**
 * Fill in what a site lacks with neutral defaults. A site may come without the
 * fields of ConstellaWP 0.30: from Raycast's cache of an earlier version of
 * the extension, or from an instance without the public API switched on.
 * Every screen reads sites through here, so none of them crashes on a gap.
 */
export function normalizeSite(
  raw: Partial<Site> & Pick<Site, "id" | "name" | "url">,
  account: Pick<Account, "host">,
): Site {
  const pending = raw.pending_updates;
  return {
    status: "active",
    wp_version: null,
    php_version: null,
    site_icon_url: null,
    is_multisite: false,
    environment: null,
    main_site_id: null,
    backups_count: 0,
    last_backup_at: null,
    client: null,
    last_seen_at: null,
    agent_version: null,
    agent_update_available: false,
    open_vulnerabilities: null,
    last_full_backup_at: null,
    read_only: false,
    busy: false,
    admin_url: null,
    ...raw,
    tags: raw.tags ?? [],
    connection_state: raw.connection_state ?? STATE_FROM_STATUS[raw.status ?? "active"] ?? "offline",
    pending_updates: {
      core: pending?.core ?? 0,
      plugins: pending?.plugins ?? 0,
      themes: pending?.themes ?? 0,
      translations: pending?.translations ?? 0,
      total: pending?.total ?? 0,
    },
    dashboard_url: raw.dashboard_url ?? `${account.host}/sites/${encodeURIComponent(raw.id)}/dashboard`,
  };
}

// ── Reads ────────────────────────────────────────────────────────────────

export async function fetchSites(account: Account, filters?: SiteFilters, signal?: AbortSignal): Promise<Site[]> {
  if (isDemoMode()) {
    return mockSites.filter((site) => !filters?.has_updates || site.pending_updates.total > 0);
  }
  const sites = await api.getSites(connectionFor(account), filters, signal);
  return sites.map((site) => normalizeSite(site, account));
}

export async function fetchSite(account: Account, siteId: string, signal?: AbortSignal): Promise<Site> {
  if (isDemoMode()) return mockSites.find((site) => site.id === siteId) ?? mockSites[0];
  return normalizeSite(await api.getSite(connectionFor(account), siteId, signal), account);
}

export async function fetchOverview(account: Account, signal?: AbortSignal): Promise<Overview> {
  if (isDemoMode()) return mockOverview();
  return api.getOverview(connectionFor(account), signal);
}

export async function fetchSiteUpdates(account: Account, siteId: string, signal?: AbortSignal): Promise<SiteUpdates> {
  if (isDemoMode()) return mockSiteUpdates(siteId);
  return api.getSiteUpdates(connectionFor(account), siteId, signal);
}

export async function fetchInventory(account: Account, siteId: string, signal?: AbortSignal): Promise<Inventory> {
  if (isDemoMode()) return mockInventory(siteId);
  return api.getSiteInventory(connectionFor(account), siteId, signal);
}

export async function fetchExtensionSites(
  account: Account,
  extension: { plugin: string } | { theme: string },
  signal?: AbortSignal,
): Promise<ExtensionRow[]> {
  if (isDemoMode()) return mockExtensionSites("plugin" in extension ? extension.plugin : extension.theme);
  return api.getExtensionSites(connectionFor(account), extension, signal);
}

export async function fetchBackupsPage(
  account: Account,
  siteId: string,
  next?: string | null,
  signal?: AbortSignal,
): Promise<Page<Backup>> {
  if (isDemoMode()) return { data: mockBackups(siteId), next: null };
  return api.getBackupsPage(connectionFor(account), siteId, next, signal);
}

export async function fetchJobsPage(
  account: Account,
  filters?: JobFilters & { per_page?: number },
  next?: string | null,
  signal?: AbortSignal,
): Promise<Page<Job>> {
  if (isDemoMode()) return { data: mockJobs(filters?.site), next: null };
  return api.getJobsPage(connectionFor(account), filters, next, signal);
}

export async function fetchJob(account: Account, jobId: string, signal?: AbortSignal): Promise<Job> {
  if (isDemoMode()) return mockJob(jobId);
  return api.getJob(connectionFor(account), jobId, signal);
}

export async function fetchVulnerabilitiesPage(
  account: Account,
  filters?: api.VulnerabilityFilters & { site?: string },
  next?: string | null,
  signal?: AbortSignal,
): Promise<Page<Vulnerability>> {
  if (isDemoMode()) {
    return {
      data: mockVulnerabilities.filter((finding) => !filters?.site || finding.site.id === filters.site),
      next: null,
    };
  }
  return api.getVulnerabilitiesPage(connectionFor(account), filters, next, signal);
}

// ── Actions ──────────────────────────────────────────────────────────────

export async function startBackup(
  account: Account,
  siteId: string,
  idempotencyKey: string,
  description?: string,
): Promise<JobAccepted> {
  if (isDemoMode()) return { job: mockStartJob(siteId, "backup") };
  return api.createBackup(connectionFor(account), siteId, idempotencyKey, description);
}

export async function startUpdates(
  account: Account,
  siteId: string,
  idempotencyKey: string,
  body: UpdateRequest,
): Promise<UpdatesAccepted> {
  if (isDemoMode()) {
    const backupJob = body.backup_first ? mockStartJob(siteId, "backup", { label: "Pre-update backup" }) : null;
    const type = body.all
      ? "update_all"
      : body.core
        ? "update_core"
        : body.themes?.length
          ? "update_themes"
          : "update_plugins";
    return { job: mockStartJob(siteId, type, { after: backupJob?.id }), backup_job: backupJob };
  }
  return api.runUpdates(connectionFor(account), siteId, idempotencyKey, body);
}

export async function startAgentUpdate(account: Account, siteId: string, idempotencyKey: string): Promise<JobAccepted> {
  if (isDemoMode()) {
    return { job: mockStartJob(siteId, "update_plugins", { agentUpdate: true, label: "Agent update" }) };
  }
  return api.updateAgent(connectionFor(account), siteId, idempotencyKey);
}

export async function startRefresh(account: Account, siteId: string, idempotencyKey: string): Promise<SiteRefreshed> {
  if (isDemoMode()) {
    return {
      site: mockSites.find((site) => site.id === siteId) ?? mockSites[0],
      inventory_job: mockStartJob(siteId, "inventory"),
    };
  }
  return api.refreshSite(connectionFor(account), siteId, idempotencyKey, true);
}

export async function startRetry(account: Account, job: Job, idempotencyKey: string): Promise<JobAccepted> {
  if (isDemoMode()) return { job: mockStartJob(job.site_id, job.type as Parameters<typeof mockStartJob>[1]) };
  return api.retryJob(connectionFor(account), job.id, idempotencyKey);
}
