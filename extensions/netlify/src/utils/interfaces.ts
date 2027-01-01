export interface AuditLog {
  id: string;
  payload: {
    actor_name: string;
    action: string;
    log_type: 'team' | 'site';
    timestamp: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traits: any;
  };
}

export interface Committer {
  id: string;
  last_seen: string;
  member_id?: string;
  provider: GitProvider;
  provider_slug: string;
}

export type DeployContext = 'production' | 'deploy-preview' | 'branch-deploy';

export type DeployState =
  | 'retrying'
  | 'new'
  | 'pending_review'
  | 'accepted'
  | 'enqueued'
  | 'building'
  | 'uploading'
  | 'uploaded'
  | 'preparing'
  | 'prepared'
  | 'processing'
  | 'processed'
  | 'error'
  | 'rejected'
  | 'skipped'
  | 'canceled'
  | 'cancelled'
  | 'deleted'
  | 'ready';

export interface Deploy {
  branch?: string;
  commit_ref?: string;
  commit_url?: string;
  committer?: string;
  context: DeployContext;
  created_at: string;
  deploy_time?: number | null;
  deploy_ssl_url: string;
  error_message?: string;
  id: string;
  links: {
    alias: string;
    branch?: string;
    permalink: string;
  };
  manual_deploy: boolean;
  locked?: boolean;
  published_at?: string | null;
  review_id?: number;
  review_url?: string;
  site_id: string;
  state: DeployState;
  title?: string;
  updated_at: string;
  url: string;
}

export interface Directory {
  fullPath: string;
  lastModified: number;
  name: string;
  subpath: string;
  remotes: Remote[];
  siteId: string;
}

export interface Domain {
  id: string;
  account_id: string;
  account_name: string;
  account_slug: string;
  created_at: string;
  domain?: {
    auto_renew: boolean;
    auto_renew_at: string;
    expires_at: string;
    renewal_price: string;
  };
  name: string;
  updated_at: string;
}

export interface DNSRecord {
  hostname: string;
  type: string;
  ttl: number;
  priority: number | null;
  weight: number | null;
  port: number | null;
  flag: number | null;
  tag: string | null;
  id: string;
  site_id: string | null;
  dns_zone_id: string;
  // errors: [],
  managed: boolean;
  value: string;
}

export interface CreateDNSRecord {
  type: string;
  hostname: string;
  value: string;
  ttl: number | null;
  priority: number | null;
  weight: number | null;
  port: number | null;
  flag: number | null;
  tag: string | null;
}

export interface DomainSearch {
  available: boolean;
  delegated_domain: string;
  name: string; // see api.searchDomains()
  owned_by_account?: boolean;
  price: string | null;
  renewal_price: string | null;
}

type Scope = 'builds' | 'functions' | 'runtime' | 'post-processing';
interface EnvVarValue {
  id: string;
  /** Missing when Netlify hides the value, e.g. for secrets outside local development. */
  value?: string;
  context:
    | 'all'
    | 'dev'
    | 'dev-server'
    | 'branch-deploy'
    | 'deploy-preview'
    | 'production'
    | 'branch';
  context_parameter?: string;
  role?: string;
}
export interface EnvVar {
  key: string;
  scopes: Scope[];
  values: EnvVarValue[];
  is_secret: boolean;
  updated_at: string;
  updated_by: {
    id: string;
    full_name: string;
    email: string;
    avatar_url: string;
  };
}

export type Framework =
  | 'angular'
  | 'astro'
  | 'eleventy'
  | 'gatsby'
  | 'hugo'
  | 'hydrogen'
  | 'next'
  | 'nuxt'
  | 'remix'
  | 'solid'
  | 'unknown'
  | null
  | undefined;

export type GitProvider =
  | 'azure'
  | 'azure-devops'
  | 'bitbucket'
  | 'github'
  | 'github_enterprise'
  | 'gitlab'
  | 'gitlab_self_hosted'
  | 'unknown';

export interface Member {
  avatar: string;
  connected_accounts: {
    bitbucket?: string;
    github?: string;
    gitlab?: string;
  };
  email: string;
  id: string;
  full_name: string;
  pending?: boolean;
  role: Role;
  site_access: 'all' | 'selected' | 'none';
}

export interface Reviewer {
  email: string;
  full_name?: string;
  id: string;
  state: 'pending' | 'approved';
}

export interface Remote {
  host: string;
  name: string;
  url: string;
}

// "Controller" is the API name for Billing Admin.
export type Role =
  'Owner' | 'Developer' | 'Collaborator' | 'Reviewer' | 'Controller';

export interface Site {
  account_id: string;
  account_name: string;
  account_slug: string;
  admin_url: string;
  build_settings: {
    provider: GitProvider;
    repo_path: string;
    repo_url: string;
  };
  created_at: string;
  id: string;
  name: string;
  published_deploy?: {
    branch?: string;
    context?: DeployContext;
    framework?: Framework;
    id: string;
    locked?: boolean;
    published_at: string;
  };
  screenshot_url: string;
  ssl_url: string;
  updated_at: string;
}

export interface Team {
  id: string;
  enforce_saml: 'not_enforced' | 'enforced_strict' | 'enforced_with_fallback';
  name: string;
  org_saml_enabled: boolean;
  role: Role;
  roles_allowed: Role[];
  slug: string;
  team_logo_url?: string;
  type_name?: string;
  plan_credits?: number | null;
  /** Only the allowance is typed: the API's `used` counters don't match reality. */
  capabilities?: { credits?: { included?: number | null } };
  current_usage_period_start?: string | null;
  next_usage_period_start?: string | null;
  auto_topup_enabled?: boolean;
}

export interface User {
  favorite_sites: string[];
  preferred_account_id: string;
}

export interface BuildHook {
  id: string;
  title: string;
  branch: string;
  url: string;
  site_id: string;
  created_at: string;
}

export interface DeployedBranch {
  id: string;
  deploy_id: string;
  name: string;
  slug: string;
  url: string;
  ssl_url: string;
}

export interface BuildStatus {
  active: number;
  pending_concurrency: number;
  enqueued: number;
  build_count: number;
  minutes: {
    current: number;
    current_average_sec: number;
    previous: number;
    period_start_date: string;
    period_end_date: string;
    last_updated_at: string;
    included_minutes: string | null;
    included_minutes_with_packs: string | null;
  };
}

export type EnvVarContext = EnvVarValue['context'];

export interface EnvVarInput {
  key: string;
  scopes?: Scope[];
  is_secret?: boolean;
  values: {
    context: EnvVarContext;
    context_parameter?: string;
    value: string;
  }[];
}

export type AgentRunState =
  | 'new'
  | 'running'
  | 'await_input'
  | 'interrupted'
  | 'error'
  | 'done'
  | 'cancelled'
  | 'archived';

export interface AgentRun {
  id: string;
  site_id?: string;
  state?: string;
  title?: string;
  current_task?: string;
  created_at?: string;
  updated_at?: string;
  branch?: string;
  result_branch?: string;
  pr_url?: string;
  pr_state?: string;
  pr_number?: number;
  has_result_diff?: boolean;
  latest_session_deploy_url?: string;
  preview_state?: string | null;
  user?: { full_name?: string };
}

export interface AgentRunSession {
  created_at?: string;
  done_at?: string;
  prompt?: string;
  agent_config?: { agent?: string; model?: string };
  result?: string;
  usage?: { total_credits_cost?: number };
}
