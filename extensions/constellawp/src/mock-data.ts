// Demo mode, for screenshots and for trying the screens without an account.
//
// To turn it on: set DEMO_MODE to true, then run `npm run dev`. It only ever
// works in development (`npm run dev`): a build installed from the Store
// ignores the constant. Every name below is fictional: sites, clients,
// plugins and findings alike. Never put a real client or a real
// vulnerability record here.

import { environment } from "@raycast/api";
import type { Account } from "./accounts";
import type {
  Backup,
  ExtensionRow,
  Inventory,
  InventoryItem,
  Job,
  JobType,
  Overview,
  PendingItem,
  Site,
  SiteUpdates,
  Vulnerability,
} from "./api/types";

const DEMO_MODE = false;

export function isDemoMode(): boolean {
  return DEMO_MODE && environment.isDevelopment;
}

const DEMO_HOST = "https://ca.constellawp.com";

const READ = ["sites:read", "updates:read", "backups:read", "jobs:read", "vulnerabilities:read"];
const ACTIONS = ["sites:sync", "backups:create", "updates:run"];

export const mockAccounts: Account[] = [
  {
    id: "demo-juniper-studio",
    source: "manual",
    name: "Juniper Studio",
    token: "demo",
    host: DEMO_HOST,
    organizationId: "demo-org-1",
    userName: "Alex Martin",
    role: "owner",
    plan: "team",
    tokenPreset: "maintenance",
    abilities: [...READ, ...ACTIONS],
  },
  {
    id: "demo-northfield-outfitters",
    source: "manual",
    name: "Northfield Outfitters",
    token: "demo",
    host: DEMO_HOST,
    organizationId: "demo-org-2",
    userName: "Alex Martin",
    role: "admin",
    plan: "solo",
    tokenPreset: "read",
    abilities: READ,
  },
];

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

const clients = {
  northfieldOutfitters: { id: "demo-client-1", name: "Northfield Outfitters" },
  marlowBakery: { id: "demo-client-2", name: "Marlow Bakery" },
  lanternLegal: { id: "demo-client-3", name: "Lantern Legal" },
  daybreakFoundation: { id: "demo-client-4", name: "Daybreak Foundation" },
};

const tags = {
  shop: { id: "demo-tag-1", name: "Shop", color: "#7c3aed" },
  retainer: { id: "demo-tag-2", name: "Retainer", color: "#059669" },
  multilingual: { id: "demo-tag-3", name: "Multilingual", color: "#2563eb" },
  legacy: { id: "demo-tag-4", name: "Legacy", color: "#d97706" },
};

const NO_UPDATES = { core: 0, plugins: 0, themes: 0, translations: 0, total: 0 };

function site(partial: Partial<Site> & Pick<Site, "id" | "name" | "url">): Site {
  const state =
    partial.environment === "local"
      ? "unreachable"
      : partial.status === "offline"
        ? "offline"
        : partial.status === "disconnected"
          ? "disconnected"
          : "online";
  return {
    status: "active",
    wp_version: "6.9.1",
    php_version: "8.3.14",
    site_icon_url: null,
    is_multisite: false,
    environment: "production",
    main_site_id: null,
    backups_count: 30,
    last_backup_at: hoursAgo(6),
    client: null,
    tags: [],
    connection_state: state,
    last_seen_at: state === "online" ? hoursAgo(0.1) : hoursAgo(40),
    agent_version: "1.20.0",
    agent_update_available: false,
    pending_updates: NO_UPDATES,
    open_vulnerabilities: 0,
    last_full_backup_at: hoursAgo(30),
    read_only: false,
    busy: false,
    dashboard_url: `${DEMO_HOST}/sites/${partial.id}/dashboard`,
    admin_url: `${partial.url}/wp-admin/`,
    ...partial,
  };
}

export const mockSites: Site[] = [
  site({
    id: "demo-site-01",
    name: "Northfield Outfitters",
    url: "https://northfield-outfitters.example",
    client: clients.northfieldOutfitters,
    tags: [tags.shop, tags.retainer],
    backups_count: 42,
    last_backup_at: hoursAgo(0.3),
    last_full_backup_at: hoursAgo(0.3),
    pending_updates: { core: 0, plugins: 6, themes: 1, translations: 0, total: 7 },
    open_vulnerabilities: 1,
  }),
  site({
    id: "demo-site-02",
    name: "Northfield Outfitters (Staging)",
    url: "https://staging.northfield-outfitters.example",
    client: clients.northfieldOutfitters,
    environment: "staging",
    main_site_id: "demo-site-01",
    tags: [tags.shop],
    backups_count: 4,
    last_backup_at: hoursAgo(50),
    last_full_backup_at: hoursAgo(50),
    busy: true,
  }),
  site({
    id: "demo-site-03",
    name: "Marlow Bakery",
    url: "https://marlow-bakery.example",
    client: clients.marlowBakery,
    tags: [tags.shop],
    php_version: "8.2.27",
    pending_updates: { core: 1, plugins: 2, themes: 0, translations: 3, total: 6 },
    open_vulnerabilities: 1,
    last_full_backup_at: hoursAgo(74),
  }),
  site({
    id: "demo-site-04",
    name: "Lantern Legal",
    url: "https://lantern-legal.example",
    client: clients.lanternLegal,
    tags: [tags.multilingual, tags.retainer],
    status: "offline",
    last_backup_at: hoursAgo(30),
  }),
  site({
    id: "demo-site-05",
    name: "Daybreak Foundation",
    url: "https://daybreak-foundation.example",
    client: clients.daybreakFoundation,
    tags: [tags.multilingual],
    is_multisite: true,
    agent_version: "1.18.1",
    agent_update_available: true,
  }),
  site({
    id: "demo-site-06",
    name: "Coastline Gazette",
    url: "https://coastline-gazette.example",
    tags: [tags.legacy],
    status: "disconnected",
    wp_version: "6.4.5",
    php_version: "7.4.33",
    backups_count: 0,
    last_backup_at: null,
    last_full_backup_at: null,
    pending_updates: { core: 1, plugins: 1, themes: 0, translations: 0, total: 2 },
    open_vulnerabilities: 1,
    read_only: true,
  }),
  site({
    id: "demo-site-07",
    name: "Juniper Studio",
    url: "https://juniper-studio.example",
    tags: [tags.retainer],
    backups_count: 61,
    last_backup_at: hoursAgo(1),
    last_full_backup_at: hoursAgo(1.5),
    pending_updates: { core: 0, plugins: 1, themes: 0, translations: 0, total: 1 },
  }),
  site({
    id: "demo-site-08",
    name: "Juniper Studio (Local)",
    url: "http://juniper-studio.local",
    environment: "local",
    main_site_id: "demo-site-07",
    backups_count: 0,
    last_backup_at: null,
    last_full_backup_at: null,
  }),
];

function findSite(siteId: string): Site {
  return mockSites.find((candidate) => candidate.id === siteId) ?? mockSites[0];
}

// ── Plugins and themes ───────────────────────────────────────────────────

interface Catalogue {
  slug: string;
  name: string;
  version: string;
  latest: string;
  active?: boolean;
  blockedBy?: string;
}

/** Plugins that have an update come first, in the order sites receive them. */
const plugins: Catalogue[] = [
  { slug: "nordic-forms", name: "Nordic Forms", version: "4.2.1", latest: "4.3.0" },
  { slug: "aurora-gallery", name: "Aurora Gallery", version: "2.8.0", latest: "2.9.2" },
  { slug: "borealis-seo", name: "Borealis SEO", version: "21.4", latest: "21.6" },
  { slug: "quill-blocks", name: "Quill Blocks", version: "1.12.0", latest: "1.13.0" },
  { slug: "harbor-bookings", name: "Harbor Bookings", version: "2.0.1", latest: "2.0.4", active: false },
  {
    slug: "simple-shipping-rates",
    name: "Simple Shipping Rates",
    version: "5.0.3",
    latest: "5.1.0",
    blockedBy: "Requires PHP 8.4",
  },
  { slug: "lumen-cache", name: "Lumen Cache", version: "3.1.0", latest: "3.1.0" },
  { slug: "petal-slider", name: "Petal Slider", version: "7.4.2", latest: "7.4.2", active: false },
  { slug: "tidy-redirects", name: "Tidy Redirects", version: "1.0.9", latest: "1.0.9" },
];

const themes: Catalogue[] = [
  { slug: "meadow", name: "Meadow", version: "1.4.0", latest: "1.5.0" },
  { slug: "twentytwentyfive", name: "Twenty Twenty-Five", version: "1.3", latest: "1.3", active: false },
];

function pendingItem(entry: Catalogue, isPlugin: boolean): PendingItem {
  return {
    slug: entry.slug,
    file: isPlugin ? `${entry.slug}/${entry.slug}.php` : null,
    name: entry.name,
    installed: entry.version,
    available: entry.latest,
    active: entry.active ?? true,
    package_available: entry.blockedBy === undefined,
    blocked_by: entry.blockedBy ?? null,
    blocked_after_core_update: null,
  };
}

export function mockSiteUpdates(siteId: string): SiteUpdates {
  const current = findSite(siteId);
  const counts = current.pending_updates;
  const withUpdate = plugins.filter((entry) => entry.version !== entry.latest);
  return {
    core: counts.core > 0 ? { installed: current.wp_version, available: "6.9.2", managed_by_host: false } : null,
    plugins: withUpdate.slice(0, counts.plugins).map((entry) => pendingItem(entry, true)),
    themes: themes.slice(0, counts.themes).map((entry) => pendingItem(entry, false)),
    translations: counts.translations,
    total: counts.total,
    last_inventory_at: hoursAgo(2),
    updates_unavailable: current.read_only
      ? "This site is beyond what your plan covers: nothing new runs on it."
      : current.connection_state === "online"
        ? null
        : "The site does not answer.",
    last_full_backup_at: current.last_full_backup_at,
    backup_possible: true,
  };
}

function inventoryItem(entry: Catalogue, isPlugin: boolean, hasUpdate: boolean): InventoryItem {
  return {
    slug: entry.slug,
    file: isPlugin ? `${entry.slug}/${entry.slug}.php` : null,
    name: entry.name,
    version: entry.version,
    active: entry.active ?? true,
    has_update: hasUpdate,
    available_version: hasUpdate ? entry.latest : null,
  };
}

export function mockInventory(siteId: string): Inventory {
  const updates = mockSiteUpdates(siteId);
  const pendingPlugins = new Set(updates.plugins.map((item) => item.slug));
  const pendingThemes = new Set(updates.themes.map((item) => item.slug));
  return {
    plugins: plugins.map((entry) => inventoryItem(entry, true, pendingPlugins.has(entry.slug))),
    themes: themes.map((entry) => inventoryItem(entry, false, pendingThemes.has(entry.slug))),
    last_inventory_at: updates.last_inventory_at,
  };
}

export function mockExtensionSites(slug: string): ExtensionRow[] {
  return mockSites
    .filter((candidate) => candidate.environment !== "local")
    .map((candidate) => {
      const item = mockInventory(candidate.id).plugins.find((entry) => entry.slug === slug);
      return item
        ? {
            site: { id: candidate.id, name: candidate.name, url: candidate.url },
            name: item.name,
            installed: item.version,
            available: item.available_version,
            has_update: item.has_update,
            active: item.active,
          }
        : undefined;
    })
    .filter((row): row is ExtensionRow => row !== undefined);
}

// ── Backups ──────────────────────────────────────────────────────────────

const destinations = {
  main: { id: "demo-dest-1", name: "Main Storage", provider: "s3" },
  offsite: { id: "demo-dest-2", name: "Offsite Copy", provider: "s3" },
};

function backup(index: number, siteId: string): Backup {
  const hours = 6 + index * 24;
  const scope = index % 7 === 3 ? "database-only" : index % 7 === 0 ? "full" : "differential";
  const origin = index === 2 ? "pre_update" : index === 5 ? "manual" : "policy";
  const copies = index % 2 === 0 ? [destinations.main, destinations.offsite] : [destinations.main];
  return {
    id: `demo-backup-${siteId}-${index}`,
    created_at: hoursAgo(hours),
    size_bytes:
      scope === "database-only" ? 48_000_000 : scope === "full" ? 1_840_000_000 : 210_000_000 + index * 3_000_000,
    scope,
    parent_backup_id: scope === "differential" ? `demo-backup-${siteId}-${index - (index % 7)}` : null,
    expires_at: new Date(Date.now() + (30 * 24 - hours) * 3_600_000).toISOString(),
    origin,
    destination: copies[0],
    destinations: copies,
    manifest: {
      format: 2,
      min_agent_version: "1.14.0",
      scope,
      wp_version: "6.9.1",
      php_version: "8.3.14",
      plugin_version: "1.20.0",
      safety: origin === "pre_update",
    },
  };
}

export function mockBackups(siteId: string): Backup[] {
  const count = findSite(siteId).backups_count;
  return Array.from({ length: Math.min(count, 40) }, (_, index) => backup(index, siteId));
}

// ── Jobs ─────────────────────────────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  backup: "Backup",
  update_all: "Update all",
  update_plugins: "Plugin update",
  update_core: "WordPress update",
  update_themes: "Theme update",
  inventory: "Inventory sync",
};

function job(partial: Partial<Job> & Pick<Job, "id" | "site_id" | "type" | "status">): Job {
  const current = findSite(partial.site_id);
  const finished = ["success", "warning", "failed"].includes(partial.status);
  return {
    site_name: current.name,
    type_label: TYPE_LABELS[partial.type] ?? partial.type,
    agent_update: false,
    progress: null,
    progress_message: null,
    current_item: null,
    waiting_for_backup: false,
    updated_count: null,
    failed_count: null,
    blocked_count: null,
    error: null,
    reasons: null,
    created_at: hoursAgo(1),
    started_at: hoursAgo(1),
    finished_at: finished ? hoursAgo(0.9) : null,
    duration: finished ? "2 min 40 s" : null,
    dashboard_url: `${DEMO_HOST}/jobs/${partial.id}`,
    origin: { via: "dashboard" },
    poll_after_seconds: finished ? null : 5,
    ...partial,
  };
}

const recentJobs: Job[] = [
  job({
    id: "demo-job-1",
    site_id: "demo-site-02",
    type: "backup",
    status: "running",
    progress: 42,
    progress_message: "Uploading the archive",
    started_at: hoursAgo(0.05),
    created_at: hoursAgo(0.05),
  }),
  job({
    id: "demo-job-2",
    site_id: "demo-site-07",
    type: "backup",
    status: "success",
    created_at: hoursAgo(1.5),
    started_at: hoursAgo(1.5),
    finished_at: hoursAgo(1.45),
    duration: "3 min 12 s",
    origin: { via: "schedule" },
  }),
  job({
    id: "demo-job-3",
    site_id: "demo-site-03",
    type: "update_all",
    status: "warning",
    updated_count: 5,
    failed_count: 1,
    blocked_count: 0,
    reasons: { "simple-shipping-rates": "Requires PHP 8.4" },
    created_at: hoursAgo(5),
    started_at: hoursAgo(5),
    finished_at: hoursAgo(4.9),
    duration: "4 min 03 s",
  }),
  job({
    id: "demo-job-4",
    site_id: "demo-site-04",
    type: "backup",
    status: "failed",
    error: "The site did not answer within 60 seconds.",
    created_at: hoursAgo(9),
    started_at: hoursAgo(9),
    finished_at: hoursAgo(8.98),
    duration: "1 min 02 s",
    origin: { via: "schedule" },
  }),
  job({
    id: "demo-job-5",
    site_id: "demo-site-01",
    type: "inventory",
    status: "success",
    created_at: hoursAgo(20),
    started_at: hoursAgo(20),
    finished_at: hoursAgo(19.99),
    duration: "8 s",
    origin: { via: "system" },
  }),
];

/** Jobs started from the extension in demo mode: they run for about 20 seconds. */
const started = new Map<string, { job: Job; at: number; after?: string }>();

export function mockStartJob(
  siteId: string,
  type: JobType,
  options?: { agentUpdate?: boolean; after?: string; label?: string },
): Job {
  const id = `demo-started-${started.size + 1}-${Date.now()}`;
  const created = job({
    id,
    site_id: siteId,
    type,
    status: "queued",
    agent_update: options?.agentUpdate ?? false,
    type_label: options?.label ?? TYPE_LABELS[type] ?? type,
    waiting_for_backup: options?.after !== undefined,
    created_at: new Date().toISOString(),
    started_at: null,
    poll_after_seconds: 3,
    origin: { via: "api", client: "Raycast" },
  });
  started.set(id, { job: created, at: Date.now(), after: options?.after });
  return created;
}

const DEMO_ITEMS = ["Nordic Forms", "Aurora Gallery", "Borealis SEO", "Quill Blocks", "Meadow"];

export function mockJob(jobId: string): Job {
  const entry = started.get(jobId);
  if (!entry) return recentJobs.find((candidate) => candidate.id === jobId) ?? recentJobs[0];

  // An update waiting for its backup starts when the backup ends.
  const blocker = entry.after ? started.get(entry.after) : undefined;
  const origin = blocker ? blocker.at + 20_000 : entry.at;
  const seconds = (Date.now() - origin) / 1000;

  if (seconds < 3) return { ...entry.job, waiting_for_backup: blocker !== undefined && seconds < 0 };
  if (seconds < 20) {
    const progress = Math.round(((seconds - 3) / 17) * 100);
    const isUpdate = entry.job.type.startsWith("update");
    return {
      ...entry.job,
      status: "running",
      waiting_for_backup: false,
      started_at: new Date(origin + 3000).toISOString(),
      progress,
      progress_message: isUpdate ? null : progress < 70 ? "Archiving files" : "Uploading the archive",
      current_item: isUpdate
        ? {
            key: "demo",
            name: DEMO_ITEMS[Math.min(DEMO_ITEMS.length - 1, Math.floor(progress / 20))],
            state: "running",
          }
        : null,
    };
  }
  return {
    ...entry.job,
    status: "success",
    waiting_for_backup: false,
    progress: 100,
    updated_count: entry.job.type.startsWith("update") ? 7 : null,
    failed_count: entry.job.type.startsWith("update") ? 0 : null,
    finished_at: new Date(origin + 20_000).toISOString(),
    duration: "17 s",
    poll_after_seconds: null,
  };
}

export function mockJobs(siteId?: string): Job[] {
  const mine = [...started.keys()].map((id) => mockJob(id)).reverse();
  return [...mine, ...recentJobs].filter((candidate) => !siteId || candidate.site_id === siteId);
}

// ── Vulnerabilities ──────────────────────────────────────────────────────

const DEMO_NOTICE = {
  holder: "demo",
  notice: "Demo data: a fictional finding, from no real source.",
  license: null,
  license_url: null,
};

export const mockVulnerabilities: Vulnerability[] = [
  {
    id: "demo-vuln-1",
    site: { id: "demo-site-06", name: "Coastline Gazette" },
    component: { type: "plugin", slug: "harbor-bookings", name: "Harbor Bookings", installed_version: "2.0.1" },
    title: "Harbor Bookings <= 2.0.3 - Unauthenticated SQL Injection",
    severity: "critical",
    score: 9.8,
    cve: null,
    record_url: null,
    notices: [DEMO_NOTICE],
    status: "open",
    opened_at: hoursAgo(26),
    resolved_at: null,
  },
  {
    id: "demo-vuln-2",
    site: { id: "demo-site-01", name: "Northfield Outfitters" },
    component: { type: "plugin", slug: "aurora-gallery", name: "Aurora Gallery", installed_version: "2.8.0" },
    title: "Aurora Gallery <= 2.9.1 - Authenticated (Contributor+) Stored Cross-Site Scripting",
    severity: "medium",
    score: 6.4,
    cve: null,
    record_url: null,
    notices: [DEMO_NOTICE],
    status: "open",
    opened_at: hoursAgo(50),
    resolved_at: null,
  },
  {
    id: "demo-vuln-3",
    site: { id: "demo-site-03", name: "Marlow Bakery" },
    component: {
      type: "plugin",
      slug: "simple-shipping-rates",
      name: "Simple Shipping Rates",
      installed_version: "5.0.3",
    },
    title: "Simple Shipping Rates <= 5.0.9 - Missing Authorization to Settings Update",
    severity: "high",
    score: 7.5,
    cve: null,
    record_url: null,
    notices: [DEMO_NOTICE],
    status: "open",
    opened_at: hoursAgo(80),
    resolved_at: null,
  },
];

// ── Overview ─────────────────────────────────────────────────────────────

export function mockOverview(): Overview {
  const count = (state: string) => mockSites.filter((candidate) => candidate.connection_state === state).length;
  const withUpdates = mockSites.filter((candidate) => candidate.pending_updates.total > 0);
  const jobs = mockJobs();
  const reasons = {
    uptime_down: 0,
    offline: count("offline"),
    disconnected: count("disconnected"),
    vulnerable: 1,
    backup_failed: new Set(
      jobs
        .filter((candidate) => candidate.type === "backup" && candidate.status === "failed")
        .map((job) => job.site_id),
    ).size,
  };
  const flagged = reasons.disconnected + reasons.vulnerable + reasons.backup_failed;
  return {
    sites: {
      total: mockSites.length,
      online: count("online"),
      offline: count("offline"),
      disconnected: count("disconnected"),
      unreachable: count("unreachable"),
      revoked: count("revoked"),
    },
    pending_updates: {
      sites: withUpdates.length,
      total: withUpdates.reduce((sum, candidate) => sum + candidate.pending_updates.total, 0),
    },
    agent_updates: mockSites.filter((candidate) => candidate.agent_update_available).length,
    vulnerabilities: { critical: 1, high: 1, medium: 1, low: 0, none: 0, unrated: 0 },
    uptime: null,
    jobs: {
      running: jobs.filter((candidate) => candidate.status === "running" || candidate.status === "queued").length,
      failed_last_24h: jobs.filter((candidate) => candidate.status === "failed").length,
    },
    attention: count("offline") + count("disconnected") + 1 + 2,
    health: {
      state: reasons.offline > 0 ? "down" : flagged > 0 ? "warning" : "ok",
      sites: reasons.offline + flagged,
      reasons,
    },
    generated_at: new Date().toISOString(),
  };
}
