// Shapes returned by the ConstellaWP public API (v1), written by hand from
// the contract `openapi/v1.yaml` of constellawp-saas (release 0.30.0). Keep
// this file free of Raycast imports: the CLI shares the whole src/api folder.

export type Role = "owner" | "admin" | "member";

export type Plan = "free" | "solo" | "team";

/** GET /api/v1/me */
export interface Me {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role | string;
  };
  organization: {
    id: string;
    name: string;
    region: string | null;
    plan: Plan | string;
  };
  abilities: string[];
  token?: {
    name: string;
    /** `read`, `maintenance`, `local`, `custom`, or null for older tokens. */
    preset: string | null;
    expires_at: string | null;
    restrictions: unknown;
  };
}

/** GET /api/v1/overview */
export interface Overview {
  sites: {
    total: number;
    online: number;
    offline: number;
    disconnected: number;
    unreachable: number;
    revoked: number;
  };
  pending_updates: { sites: number; total: number };
  agent_updates: number;
  /** Open findings by severity; null when they are not shown to the token's owner. */
  vulnerabilities: Partial<Record<VulnerabilitySeverity | "unrated", number>> | null;
  jobs: { running: number; failed_last_24h: number };
  /** Sites by uptime state; null (or missing, before 0.31) when uptime is not shown to the token's owner. */
  uptime?: { down: number; blocked: number; up: number; not_monitored: number } | null;
  /** Sites down, offline or disconnected, jobs failed in 24 hours, critical and high findings. */
  attention: number;
  /** The fleet in one word, and why. Missing from ConstellaWP before it was added. */
  health?: FleetHealth;
  generated_at: string;
}

export type HealthState = "ok" | "warning" | "down";

/**
 * `down` when a site is down for its visitors or offline; `warning` when one
 * is disconnected, has an open critical or high finding, or saw its latest
 * backup of the day fail; `ok` otherwise. Pending updates and update jobs
 * never change it. Every reason ConstellaWP knows is present, 0 when none.
 */
export interface FleetHealth {
  state: HealthState;
  /** Sites behind the state; a site with several reasons counts once. */
  sites: number;
  /** Sites per reason. More reasons may come (certificates, domains…). */
  reasons: Partial<Record<"uptime_down" | "offline" | "disconnected" | "vulnerable" | "backup_failed", number>> &
    Record<string, number>;
}

/** `status` of a site as the SaaS stores it. */
export type SiteStatus = "active" | "offline" | "disconnected" | "revoked";

/**
 * The one word the dashboard says about the site's link with ConstellaWP.
 * `unreachable` is a local copy that went quiet (its computer sleeps), not an outage.
 */
export type ConnectionState = "online" | "offline" | "unreachable" | "disconnected" | "revoked";

/** The four values of WP_ENVIRONMENT_TYPE, or null when unknown. */
export type SiteEnvironment = "production" | "staging" | "development" | "local";

export interface Reference {
  id: string;
  name: string;
}

export interface SiteReference extends Reference {
  url: string;
}

export interface SiteTag {
  id: string;
  name: string;
  color: string | null;
}

/** Counts of what can be updated on a site. */
export interface PendingUpdates {
  core: number;
  plugins: number;
  themes: number;
  translations: number;
  total: number;
}

/** One item of GET /api/v1/sites, and the body of GET /api/v1/sites/{site} */
export interface Site {
  id: string;
  name: string;
  url: string;
  status: SiteStatus | string;
  wp_version: string | null;
  php_version: string | null;
  site_icon_url: string | null;
  is_multisite: boolean;
  environment: SiteEnvironment | null;
  main_site_id: string | null;
  backups_count: number;
  /** Any backup, full or not. */
  last_backup_at: string | null;
  client: Reference | null;
  tags: SiteTag[];
  connection_state: ConnectionState | string;
  last_seen_at: string | null;
  agent_version: string | null;
  agent_update_available: boolean;
  pending_updates: PendingUpdates;
  /** Null when vulnerabilities are not shown to the token's owner. */
  open_vulnerabilities: number | null;
  /** The last full backup that can be restored. */
  last_full_backup_at: string | null;
  /** Beyond what the plan covers: nothing new runs on it. */
  read_only: boolean;
  /** An update, a backup or a restore holds the site. */
  busy: boolean;
  dashboard_url: string;
  admin_url: string | null;
}

/** Filters of GET /api/v1/sites */
export interface SiteFilters {
  search?: string;
  client?: string;
  tag?: string;
  environment?: SiteEnvironment;
  state?: ConnectionState;
  has_updates?: boolean;
  has_vulnerabilities?: boolean;
}

/** A plugin or theme waiting for an update. */
export interface PendingItem {
  slug: string;
  /** Plugins only: `woocommerce/woocommerce.php`. */
  file: string | null;
  name: string | null;
  installed: string | null;
  available: string | null;
  active: boolean;
  package_available: boolean;
  /** Why it cannot be installed now, as a sentence ("Requires PHP 8.2"). */
  blocked_by: string | null;
  blocked_after_core_update: string | null;
}

/** GET /api/v1/sites/{site}/updates */
export interface SiteUpdates {
  core: { installed: string | null; available: string | null; managed_by_host: boolean } | null;
  plugins: PendingItem[];
  themes: PendingItem[];
  translations: number;
  total: number;
  last_inventory_at: string | null;
  /** Null when updates can be started; otherwise why not. */
  updates_unavailable: string | null;
  last_full_backup_at: string | null;
  backup_possible: boolean;
}

export interface InventoryItem {
  slug: string;
  file: string | null;
  name: string | null;
  version: string | null;
  active: boolean;
  has_update: boolean;
  available_version: string | null;
}

/** GET /api/v1/sites/{site}/inventory */
export interface Inventory {
  plugins: InventoryItem[];
  themes: InventoryItem[];
  last_inventory_at: string | null;
}

/** One row of GET /api/v1/updates?plugin= or ?theme= */
export interface ExtensionRow {
  site: SiteReference;
  name: string | null;
  installed: string | null;
  available: string | null;
  has_update: boolean;
  active: boolean;
}

/** Body of POST /api/v1/sites/{site}/updates */
export interface UpdateRequest {
  all?: boolean;
  core?: boolean;
  translations?: boolean;
  plugins?: { slug: string; file?: string }[];
  themes?: { slug: string }[];
  /** Required, true or false: the API never decides for the person. */
  backup_first: boolean;
}

export type BackupScope = "full" | "database-only" | "differential";

export type BackupOrigin = "policy" | "manual" | "pre_update";

export interface BackupDestination {
  id: string;
  name: string;
  provider: string;
}

/** One item of GET /api/v1/sites/{site}/backups */
export interface Backup {
  id: string;
  created_at: string;
  size_bytes: number | null;
  scope: BackupScope | string | null;
  parent_backup_id: string | null;
  expires_at: string | null;
  origin: BackupOrigin | string | null;
  destination: BackupDestination | null;
  destinations: BackupDestination[];
  manifest: {
    format: number;
    min_agent_version: string | null;
    scope: string | null;
    wp_version: string | null;
    php_version: string | null;
    plugin_version: string | null;
    safety: boolean;
  };
}

export type JobStatus = "queued" | "running" | "success" | "warning" | "failed";

export type JobType =
  | "backup"
  | "restore"
  | "server_restore"
  | "update_all"
  | "update_core"
  | "update_plugins"
  | "update_themes"
  | "inventory"
  | "performance_scan";

export interface JobOrigin {
  via: "dashboard" | "api" | "mcp" | "schedule" | "system" | string;
  token_id?: number;
  token_name?: string;
  client?: string;
}

/** A job, from GET /api/v1/jobs/{job} or an action's answer. */
export interface Job {
  id: string;
  site_id: string;
  site_name: string | null;
  type: JobType | string;
  type_label: string;
  /** The ConstellaWP agent's own update (an update_plugins job). */
  agent_update: boolean;
  status: JobStatus | string;
  progress: number | null;
  progress_message: string | null;
  current_item: { key: string; name: string; state: string } | null;
  /** An update queued behind the backup it asked for. */
  waiting_for_backup: boolean;
  updated_count: number | null;
  failed_count: number | null;
  blocked_count: number | null;
  error: string | null;
  /** Why each item failed or was skipped, by item. */
  reasons: Record<string, string> | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  /** How long it ran, as words ("3 min 12 s"). */
  duration: string | null;
  dashboard_url: string;
  origin: JobOrigin | null;
  /** When to ask again; null once the job is over. */
  poll_after_seconds: number | null;
}

/** Filters of GET /api/v1/jobs */
export interface JobFilters {
  site?: string;
  status?: JobStatus;
  type?: JobType;
}

/** 202 answer of an action. */
export interface JobAccepted {
  job: Job;
}

/** 202 answer of POST /sites/{site}/updates: the update, and the backup it waits for. */
export interface UpdatesAccepted {
  job: Job;
  backup_job: Job | null;
}

/** 200 answer of POST /sites/{site}/refresh */
export interface SiteRefreshed {
  site: Site;
  inventory_job: Job | null;
}

export type VulnerabilitySeverity = "critical" | "high" | "medium" | "low" | "none";

/** A copyright notice the source's license asks every display to show. */
export interface VulnerabilityNotice {
  holder?: string;
  notice?: string;
  license?: string | null;
  license_url?: string | null;
}

/** One item of GET /api/v1/vulnerabilities */
export interface Vulnerability {
  id: string;
  site: Reference;
  component: {
    type: "plugin" | "theme" | "core" | string;
    slug: string | null;
    name: string | null;
    installed_version: string | null;
  };
  title: string | null;
  severity: VulnerabilitySeverity | null;
  score: number | null;
  cve: string | null;
  record_url: string | null;
  notices: VulnerabilityNotice[];
  status: "open" | "resolved";
  opened_at: string | null;
  resolved_at: string | null;
}

/** Envelope of a paginated list. */
export interface Paginated<T> {
  data: T[];
  links?: { next: string | null };
}

/** Body of every API v1 error. */
export interface ErrorBody {
  message?: string;
  /** Stable, for a client to branch on: `site_busy`, `plan_required`… */
  code?: string;
  /** Field errors of a `validation_failed`. */
  errors?: Record<string, string[]>;
  /** The job holding the site, with a 409 `site_busy`. */
  job?: { id: string; type?: string; status?: string };
  /** Seconds before the next action, with a 429 `action_quota_reached`. */
  retry_after?: number;
  /** With `site_unreachable`. */
  site_status?: "offline" | "disconnected";
}
