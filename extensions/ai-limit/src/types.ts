export type ProviderId = "claude" | "codex" | "cursor" | "copilot" | "antigravity" | "openrouter";

export type UsageSource = "local-cli" | "local-app" | "api-key" | "manual";

export type ProviderStatus = "ok" | "stale" | "unconfigured" | "error";

export interface QuotaWindow {
  /** Stable identifier within the provider (e.g. "5h", "7d", "monthly", "credits"). */
  id: string;
  /** Short label used in compact widgets (e.g. "5h", "Weekly", "Monthly"). */
  label: string;
  /** Full label used in the dashboard detail view. */
  fullLabel: string;
  /** Used fraction from 0 to 1, if percentage-based quota applies. */
  usedPercent?: number;
  /** Remaining fraction from 0 to 100, derived when usedPercent is present. */
  remainingPercent?: number;
  /** Absolute used amount (e.g. requests or dollars). */
  used?: number;
  /** Absolute limit/entitlement (e.g. requests or dollars). */
  limit?: number;
  /** Absolute remaining amount (e.g. requests or dollars). */
  remaining?: number;
  /** Unit for absolute values. */
  unit?: "usd" | "requests" | "credits";
  /** ISO-8601 timestamp or Unix ms when this window resets. */
  resetsAt?: string;
  /** Whether this window should be prioritized in compact widgets. */
  primary?: boolean;
}

export interface ProviderUsage {
  id: ProviderId;
  /** Unique key of this account row: the provider id for the default account, <provider>:<id> for added accounts. */
  accountKey?: string;
  /** Label of an added account (undefined for the default / auto-detected account). */
  accountLabel?: string;
  name: string;
  shortName: string;
  status: ProviderStatus;
  source?: UsageSource;
  plan?: string;
  /** URL to open the provider's official usage/billing dashboard. */
  usageUrl: string;
  /** Ordered quota windows (most important first). */
  windows: QuotaWindow[];
  /** Human-readable error or setup hint when status is unconfigured/error/stale. */
  message?: string;
  /** Timestamp (ms) of the last successful fetch. */
  updatedAt?: number;
  /** True when serving cached data after a failed/rate-limited refresh. */
  isStale?: boolean;
  /** Optional provider accent color. */
  accentColor: string;
  /** Optional metadata rows shown in dashboard detail view. */
  metadata?: Array<{ label: string; value: string }>;
}

export interface ManualOverride {
  providerId: ProviderId;
  /** Account key the override belongs to (defaults to the provider id). */
  accountKey?: string;
  plan?: string;
  primaryLabel?: string;
  primaryUsedPercent?: number;
  primaryResetsAt?: string;
  secondaryLabel?: string;
  secondaryUsedPercent?: number;
  secondaryResetsAt?: string;
  balanceUsd?: number;
  note?: string;
  updatedAt: number;
}

/** An additional account of a provider, with its own token. Stored locally in Raycast LocalStorage. */
export interface Account {
  key: string;
  providerId: ProviderId;
  label: string;
  token?: string;
  /** ChatGPT-Account-Id (Codex only). */
  accountId?: string;
  enabled: boolean;
}

export interface ExtensionPrefs {
  claudeToken?: string;
  codexToken?: string;
  codexAccountId?: string;
  cursorToken?: string;
  githubToken?: string;
  openrouterApiKey?: string;
  enableAgyCli?: boolean;
  cacheTtlMinutes?: string;
  showRemaining?: "remaining" | "used";
  enableClaude?: boolean;
  enableCodex?: boolean;
  enableCursor?: boolean;
  enableCopilot?: boolean;
  enableAntigravity?: boolean;
  enableOpenRouter?: boolean;
}

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  shortName: string;
  usageUrl: string;
  accentColor: string;
  setupHint: string;
}

export const PROVIDER_META: Record<ProviderId, ProviderMeta> = {
  claude: {
    id: "claude",
    name: "Claude / Claude Code",
    shortName: "Claude",
    usageUrl: "https://claude.ai/settings/usage",
    accentColor: "#E07A5F",
    setupHint: "Sign in with Claude Code (`claude`) or set a Claude OAuth token in Preferences.",
  },
  codex: {
    id: "codex",
    name: "OpenAI Codex / ChatGPT",
    shortName: "Codex",
    usageUrl: "https://chatgpt.com/codex/settings/usage",
    accentColor: "#10A37F",
    setupHint: "Run `codex login` or set a Codex access token in Preferences.",
  },
  cursor: {
    id: "cursor",
    name: "Cursor",
    shortName: "Cursor",
    usageUrl: "https://cursor.com/dashboard?tab=usage",
    accentColor: "#4DA3FF",
    setupHint: "Sign in to Cursor desktop app or set your WorkosCursorSessionToken/access token in Preferences.",
  },
  copilot: {
    id: "copilot",
    name: "GitHub Copilot",
    shortName: "Copilot",
    usageUrl: "https://github.com/settings/copilot/features",
    accentColor: "#A371F7",
    setupHint: "Sign in with GitHub CLI (`gh auth login`), VS Code Copilot, or set a GitHub token in Preferences.",
  },
  antigravity: {
    id: "antigravity",
    name: "Antigravity / Gemini",
    shortName: "Gemini",
    usageUrl: "https://one.google.com/about/plans",
    accentColor: "#4285F4",
    setupHint: "Install the `agy` CLI (for automatic `agy -p /usage` check) or add a manual entry in the Dashboard.",
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    shortName: "OpenRouter",
    usageUrl: "https://openrouter.ai/settings/credits",
    accentColor: "#F59E0B",
    setupHint: "Set your OpenRouter API key in Preferences or OPENROUTER_API_KEY env var.",
  },
};

export const PROVIDER_ORDER: ProviderId[] = ["claude", "codex", "cursor", "copilot", "antigravity", "openrouter"];
