export type Pagination = { total: number; per_page: number; current_page: number; last_page: number };
export type Page<T> = { items: T[]; pagination: Pagination };

export type Team = { uuid: string; name: string; role?: string | null; is_default?: boolean };

export type Server = {
  uuid: string;
  name: string;
  ip_address: string | null;
  ipv6_address?: string | null;
  management_address?: string | null;
  status: string;
  status_readable?: string;
  state?: string | null;
  is_connected?: boolean;
  total_site?: number;
  location?: string | null;
  provider?: string | null;
  stack?: string | null;
  php_version?: string | null;
  ubuntu_version?: string | null;
  database_type?: string | null;
  dashboard_url: string;
};

export type Site = {
  uuid: string;
  name: string;
  title?: string | null;
  domain_name?: string | null;
  type: string;
  status: string;
  status_readable?: string;
  environment?: string | null;
  is_connected?: boolean;
  is_disabled?: boolean;
  php_version?: string | null;
  server_uuid: string;
  server?: { uuid: string; name: string } | null;
  is_git?: boolean;
  deploy_state?: "in_progress" | "deployed" | "failed" | "cancelled" | null;
  has_migration?: boolean;
  is_backup_supported?: boolean;
  dashboard_url: string;
};

export type Service = {
  name: string;
  label: string;
  status: string;
  version?: string | null;
  can_restart?: boolean;
};

// The agent on the server reports most figures as strings, so parse them with toNumber().
export type Monitoring = {
  cpu?: Record<string, string | number | null> | null;
  memory?: Record<string, string | number | null> | null;
  load_15m_per_core?: number | null;
  disk?: { mountPoint: string; total: string; used: string; usedPercent: string }[] | null;
  recorded_at?: string | null;
};

export type SudoUser = { uuid: string; username: string; status: string; is_temporary?: boolean };

export type SiteEvent = {
  uuid: string;
  name: string;
  type?: string;
  status: string;
  output?: string | null;
  exit_code?: number | null;
  created_at?: string;
};

export type Vulnerability = {
  uuid: string;
  slug: string;
  title: string;
  type: string;
  severity: "critical" | "high" | "medium" | "low" | "unknown";
  cvss?: number | null;
  current_version?: string | null;
  fixed_in?: string | null;
  exploited?: boolean;
  update_available?: boolean;
  advisory_url?: string | null;
};

export type UpdateItem = {
  slug: string;
  name?: string | null;
  current_version?: string | null;
  available_version?: string | null;
  is_security_update?: boolean;
  licence_needed?: boolean;
  held_reason?: string | null;
  incompatibility_reason?: string | null;
};

export type WordPressUpdates = {
  core?: {
    current_version?: string | null;
    available_version?: string | null;
    update_available?: boolean;
    is_security_update?: boolean;
  };
  plugins?: { items?: UpdateItem[] };
  themes?: { items?: UpdateItem[] };
  summary?: { total_pending?: number; security_pending?: number };
};

export type TodoAction =
  "fix" | "fix_all" | "skip" | "restore_target" | "snooze" | "ignore" | "restore" | "mark_done" | (string & {});

export type TodoTarget = { ref?: string | null; type?: string; name?: string; status?: string; can_fix?: boolean };

export type Todo = {
  key: string;
  type: string;
  status: "pending" | "ignored" | "snoozed";
  needs_attention: boolean;
  severity: "info" | "warning" | "critical";
  title: string;
  description?: string | null;
  resource?: { type?: string; uuid?: string | null; name?: string } | null;
  cta?: { label?: string; url?: string } | null;
  actions: TodoAction[];
  targets?: TodoTarget[] | null;
  target_counts?: { fixable?: number; total?: number } | null;
  fix_confirm?: { changes?: string | null; downtime?: string | null; duration?: string | null } | null;
  doc_url?: string | null;
};

export type TodoList = { items: Todo[]; counts: { todo?: number; needs_attention?: number; ignored?: number } };

export type TodoStatus = { is_terminal: boolean; target_counts: Record<string, number> };

export type Alert = {
  uuid: string;
  category: string;
  severity: string;
  title: string;
  is_recovery: boolean;
  recorded_at: string;
  is_read: boolean;
  resource: { kind: "server" | "site"; uuid: string; name: string };
};

export type OverviewServer = {
  uuid: string;
  name: string;
  status: string;
  state?: string | null;
  is_connected?: boolean;
  usage?: {
    cpu_percent?: number | null;
    ram_percent?: number | null;
    disk_percent?: number | null;
    cpu_high?: boolean;
    ram_low?: boolean;
    disk_low?: boolean;
    disk_critical?: boolean;
  } | null;
};

export type Overview = {
  servers: OverviewServer[];
  sites: { uuid: string; name: string }[];
  counts: { servers: Record<string, number>; sites: Record<string, number> };
};

export type RebootOperation = { uuid: string; status: string; is_terminal: boolean; reboot_verified: boolean };
export type UpdateOperation = { uuid: string; status: "queued" | "running" | "completed" | "failed" };
