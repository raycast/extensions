import { join } from "node:path";
import { Cache, getPreferenceValues } from "@raycast/api";
import { executeSQL } from "@raycast/utils";

import { readAntigravityAccountKey } from "../antigravity/auth.ts";
import { checkAntigravityCredentials } from "../antigravity/credential-check.ts";
import { fetchAntigravityUsage, fetchAntigravityUsageWithCli } from "../antigravity/fetcher.ts";
import { fetchAntigravityIdentity, fetchAntigravityOauthUsage } from "../antigravity/oauth.ts";
import type { AntigravityError, AntigravityIdentity, AntigravityUsage } from "../antigravity/types.ts";
import { fetchClaudeCliUsage, readClaudeCliAccount } from "../claude/cli.ts";
import { fetchClaudeUsage, listClaudeOAuthAccounts, dedupeClaudeAccounts } from "../claude/fetcher.ts";
import type { ClaudeError, ClaudeUsage } from "../claude/types.ts";
import { buildCodexAccountCandidates } from "../codex/accounts.ts";
import { listCodexOAuthAccounts, readRenewedCodexAccount, resolveCodexHome } from "../codex/auth.ts";
import { parseAdditionalHomes } from "./home-dirs.ts";
import {
  type CodexHourlyReads,
  fetchCodexHourlyReads,
  fetchCodexTokenHistory,
  fetchCodexUsage,
  mergeCodexResetCredits,
  utcDay,
} from "../codex/fetcher.ts";
import type { CodexError, CodexTokenHistory, CodexUsage } from "../codex/types.ts";
import { resolveCopilotToken } from "../copilot/auth.ts";
import { fetchCopilotUsage } from "../copilot/fetcher.ts";
import { fetchOllamaUsage } from "../ollama/fetcher.ts";
import type { QuotaSummary, QuotaError } from "./quota-data.ts";
import { cursorAuthKey, fetchCursorSession, readCursorSession } from "../cursor/fetcher.ts";
import type { CursorError, CursorUsage } from "../cursor/types.ts";
import { resolveDevinToken } from "../devin/auth.ts";
import { fetchDevinUsage } from "../devin/fetcher.ts";
import type { DevinError, DevinUsage } from "../devin/types.ts";
import { resolveMuseToken } from "../muse/auth.ts";
import { fetchMuseUsage } from "../muse/fetcher.ts";
import type { MuseError, MuseUsage } from "../muse/types.ts";
import { fetchOpencodegoUsage, OPENCODEGO_OPENCODE_KEY } from "../opencode-go/fetcher.ts";
import type { OpencodegoError, OpencodegoUsage } from "../opencode-go/types.ts";
import { readShellEnvToken, resolveOpenRouterApiKey } from "../openrouter/auth.ts";
import { fetchOpenRouterUsage } from "../openrouter/fetcher.ts";
import type { OpenRouterError, OpenRouterUsage } from "../openrouter/types.ts";
import { activityRows, type Activity, dayKey } from "./activity.ts";
import { fetchCloudActivity } from "./cloud-activity.ts";
import type { AgentId } from "./types.ts";
import { hashAuthKey } from "./usage-cache.ts";
import {
  claudeObservation,
  codexObservation,
  antigravityObservation,
  quotaObservation,
  devinObservation,
  cursorObservation,
  opencodeObservation,
  museObservation,
  routerObservation,
} from "./observations.ts";
import { createAccountsHook, createUsageHook } from "./hooks.ts";
import { readOpencodeAuthToken } from "./opencode-auth.ts";

// Raycast generates Preferences from Model Usage's manifest. Keep that dependency here
// so provider code can also run outside Raycast.
function prefValue(key: keyof Preferences): string {
  const value = getPreferenceValues<Preferences>()[key];
  return typeof value === "string" ? value.trim() : "";
}

export const useAntigravityUsage = createUsageHook<AntigravityUsage, AntigravityError>({
  agentId: "antigravity",
  observe: antigravityObservation,
  credentials: {
    check: checkAntigravityCredentials,
    error: (message) => ({ type: "unknown", message }),
  },
  fetcher: async () => {
    const result = await fetchAntigravityUsageWithCli(undefined, antigravityIdentityHourly, () =>
      fetchAntigravityUsage(undefined, googleQuota),
    );
    // The remote deadline belongs to Google. Manual refresh can still try the CLI and local server.
    if (result.error?.retryAt) return { ...result, error: { ...result.error, retryAt: undefined } };
    return result;
  },
});

/**
 * The CLI's quotas carry no email or plan, and asking Google for them on every check is wasteful: ask at most hourly per sign-in and reuse the last answer.
 * Only email and plan are stored; the key is a hash of the sign-in.
 */
async function antigravityIdentityHourly(): Promise<AntigravityIdentity | null> {
  const account = await readAntigravityAccountKey();
  if (!account) return null;
  const key = "antigravity-identity-" + hashAuthKey(account);
  const stored = readSecondary<AntigravityIdentity>(key);
  if (!isSecondaryReadDue(stored)) return stored?.value ?? null;
  const fresh = await fetchAntigravityIdentity().catch(() => null);
  writeSecondary(key, fresh ?? stored?.value);
  return fresh ?? stored?.value ?? null;
}

async function googleQuota(): ReturnType<typeof fetchAntigravityOauthUsage> {
  const account = await readAntigravityAccountKey();
  if (!account) return null;
  const key = "google-quota-wait-" + hashAuthKey(account);
  const retryAt = Number(secondaryReads.get(key));
  if (retryAt > Date.now())
    return {
      usage: null,
      error: { type: "rate_limited", message: "Google asked to wait before refreshing usage.", retryAt },
    };
  const result = await fetchAntigravityOauthUsage();
  if (result?.error?.retryAt) secondaryReads.set(key, String(result.error.retryAt));
  else secondaryReads.remove(key);
  return result;
}

const SECONDARY_READ_INTERVAL_MS = 60 * 60 * 1000;
const secondaryReads = new Cache({ namespace: "secondary-reads" });

/**
 * Extra reads that providers rate-limit (Claude limit resets, Codex token history) run at most
 * hourly per account. The last good value is kept and reused between reads.
 */
type Secondary<T> = { at: number; attemptedAt?: number; value?: T };
function readSecondary<T>(key: string): Secondary<T> | undefined {
  try {
    const raw = secondaryReads.get(key);
    return raw ? (JSON.parse(raw) as Secondary<T>) : undefined;
  } catch {
    return undefined;
  }
}

function isSecondaryReadDue(stored: Secondary<unknown> | undefined): boolean {
  return !stored || Date.now() - (stored.attemptedAt ?? stored.at) >= SECONDARY_READ_INTERVAL_MS;
}

function writeSecondary<T>(key: string, value: T | undefined): void {
  secondaryReads.set(key, JSON.stringify({ at: Date.now(), value }));
}

async function cloudInsights(provider: "ollama" | "openrouter", token: string) {
  const key = provider + "-activity-" + hashAuthKey(token);
  const stored = readSecondary<Activity[]>(key);
  const now = Date.now();
  const fresh = stored && dayKey(stored.at) === dayKey(now);
  if (fresh && !isSecondaryReadDue(stored))
    return activityRows(stored.value ?? [], now, { completed: provider === "openrouter" });
  try {
    const value = await fetchCloudActivity(provider, token);
    const rows = value ?? (fresh ? stored?.value : undefined);
    writeSecondary(key, rows);
    return activityRows(rows ?? [], now, { completed: provider === "openrouter" });
  } catch {
    return [];
  }
}

function claudeScope(account: Awaited<ReturnType<typeof listClaudeOAuthAccounts>>[number]): string {
  const who = account.identity;
  return JSON.stringify([
    account.id,
    who?.organizationUuid,
    who?.accountUuid ?? who?.email ?? hashAuthKey(account.token),
  ]);
}

export const useClaudeAccounts = createAccountsHook<
  ClaudeUsage,
  ClaudeError,
  Awaited<ReturnType<typeof listClaudeOAuthAccounts>>[number]
>({
  agentId: "claude",
  observe: claudeObservation,
  scope: claudeScope,
  resolveAccountAuthKey: (account) => JSON.stringify([claudeScope(account), account.token]),
  activityDir: (account) => join(account.configDir, "projects"),
  getAccounts: async () => {
    const homes = parseAdditionalHomes(prefValue("additionalClaudeHomes"));
    const [defaults, ...additional] = await Promise.all([
      listClaudeOAuthAccounts({ readCliAccount: readClaudeCliAccount }),
      ...homes.map((configDir) => listClaudeOAuthAccounts({ configDir, readCliAccount: readClaudeCliAccount })),
    ]);
    return dedupeClaudeAccounts([
      ...defaults,
      ...additional.flatMap((accounts, index) =>
        accounts.map((account) => ({ ...account, id: `claude-home-${index}-${account.id}` })),
      ),
    ]);
  },
  fetcher: async (account) => {
    if (account.scopeError) return { usage: null, error: account.scopeError };
    if (account.credentials.source === "cli") return fetchClaudeCliUsage(account);
    const key = "claude-resets-" + hashAuthKey(claudeScope(account));
    const stored = readSecondary<string[]>(key);
    const due = isSecondaryReadDue(stored);
    const result = await fetchClaudeUsage(account.credentials, account.identity, { readLimitResets: due });
    if (!result.usage) return result;
    if (due) {
      if (result.usage.limitResets !== undefined) writeSecondary(key, result.usage.limitResets);
      else secondaryReads.set(key, JSON.stringify({ at: 0, ...stored, attemptedAt: Date.now() }));
    }
    result.usage.limitResets ??= stored?.value;
    return result;
  },
  noAccountsError: {
    type: "not_configured",
    message:
      "Claude Code sign-in not found. Run `claude auth login`, or add its CLAUDE_CONFIG_DIR under Additional Claude Homes.",
  },
});

export const useOllamaUsage = createUsageHook<QuotaSummary, QuotaError>({
  agentId: "ollama",
  observe: quotaObservation,
  resolveAuthKey: async () => prefValue("ollamaApiKey") || process.env.OLLAMA_API_KEY?.trim() || "",
  fetcher: async (key) => {
    const result = await fetchOllamaUsage(key);
    return key && result.usage ? { ...result, insights: await cloudInsights("ollama", key) } : result;
  },
});

export const useCopilotUsage = createUsageHook<QuotaSummary, QuotaError>({
  agentId: "copilot",
  observe: quotaObservation,
  resolveAuthKey: () => resolveCopilotToken(prefValue("copilotAuthToken")),
  fetcher: fetchCopilotUsage,
});

export const useMuseUsage = createUsageHook<MuseUsage, MuseError>({
  agentId: "muse",
  observe: museObservation,
  resolveAuthKey: async () => (await resolveMuseToken(prefValue("museAccessToken"))) ?? "",
  fetcher: async (token) => {
    if (!token) {
      return {
        usage: null,
        error: {
          type: "not_configured",
          message: "Muse Code login not found. Enter a dca: token in extension settings or use a Muse auth.json file.",
        },
      };
    }
    return fetchMuseUsage(token);
  },
});

export const useDevinUsage = createUsageHook<DevinUsage, DevinError>({
  agentId: "devin",
  observe: devinObservation,
  resolveAuthKey: async () => resolveDevinToken(prefValue("devinToken")) ?? "",
  fetcher: async (apiKey) => {
    if (!apiKey) {
      return {
        usage: null,
        error: {
          type: "not_configured",
          message: "Devin sign-in not found. Run `devin auth login`, or paste your Devin token in extension settings.",
        },
      };
    }
    return fetchDevinUsage(apiKey);
  },
});

export const useCursorUsage = createUsageHook<CursorUsage, CursorError>({
  agentId: "cursor",
  observe: cursorObservation,
  resolveRequest: async () => {
    const session = await readCursorSession(prefValue("cursorCookieHeader"), executeSQL);
    const identity = cursorAuthKey(session.credential);
    const key = "cursor-identity-" + hashAuthKey(identity);
    return {
      key: session.credential?.cookieHeader ?? "",
      fetch: async () => {
        const stored = readSecondary<{ email: string | null; name: string | null; sub?: string | null }>(key);
        return fetchCursorSession(session, {
          readIdentity: isSecondaryReadDue(stored),
          identity: stored?.value,
          onIdentity: (user) => writeSecondary(key, user),
        });
      },
    };
  },
});

export const useOpencodegoUsage = createUsageHook<OpencodegoUsage, OpencodegoError>({
  agentId: "opencode-go",
  observe: opencodeObservation,
  resolveAuthKey: async () => prefValue("opencodegoApiKey") || readOpencodeAuthToken(OPENCODEGO_OPENCODE_KEY) || "",
  fetcher: async (apiKey) => {
    if (!apiKey) {
      return {
        usage: null,
        error: {
          type: "not_configured",
          message:
            "OpenCode Go API key not found. Run `opencode auth login` and choose OpenCode Go, or paste your OpenCode Go API key in extension settings.",
        },
      };
    }
    return fetchOpencodegoUsage(apiKey);
  },
});

const SHELL_MISS_KEY = "openrouter-shell-miss";
const SHELL_MISS_TTL_MS = 60 * 60 * 1000;

/**
 * Looking for OPENROUTER_API_KEY in the login shell starts a shell that runs the user's rc files.
 * When it finds nothing, don't ask again for an hour; most people never set it. Only that miss is
 * remembered: the key itself never goes into the unencrypted cache.
 */
async function shellKeyRememberingMisses(): Promise<string | null> {
  const missedAt = Number(secondaryReads.get(SHELL_MISS_KEY));
  if (Number.isFinite(missedAt) && Date.now() - missedAt < SHELL_MISS_TTL_MS) return null;
  const key = await readShellEnvToken();
  if (key) secondaryReads.remove(SHELL_MISS_KEY);
  else secondaryReads.set(SHELL_MISS_KEY, String(Date.now()));
  return key;
}

export const useOpenRouterUsage = createUsageHook<OpenRouterUsage, OpenRouterError>({
  agentId: "openrouter",
  observe: routerObservation,
  resolveAuthKey: async () =>
    (await resolveOpenRouterApiKey(prefValue("openrouterApiKey"), shellKeyRememberingMisses)) ?? "",
  fetcher: async (apiKey) => {
    if (!apiKey) {
      return {
        usage: null,
        error: {
          type: "not_configured",
          message:
            "OpenRouter API key not configured. Add it in extension settings, log in to OpenRouter through OpenCode, or set `OPENROUTER_API_KEY` in your shell.",
        },
      };
    }
    const result = await fetchOpenRouterUsage(apiKey);
    return result.usage?.source === "account"
      ? { ...result, insights: await cloudInsights("openrouter", apiKey) }
      : result;
  },
});

export const useCodexAccounts = createAccountsHook<
  CodexUsage,
  CodexError,
  ReturnType<typeof buildCodexAccountCandidates>[number]
>({
  agentId: "codex",
  observe: codexObservation,
  scope: (account) => account.accountId ?? account.id,
  activityDir: (account) => {
    if (account.source !== "codex-home") return;
    const match = /^codex-home-(\d+)-codex-active$/.exec(account.id);
    const home = match
      ? parseAdditionalHomes(prefValue("additionalCodexHomes"))[Number(match[1])]
      : account.id === "codex-active"
        ? resolveCodexHome()
        : null;
    return home ? join(home, "sessions") : undefined;
  },
  getAccounts: async () => {
    const defaultAccounts = listCodexOAuthAccounts();
    const additionalAccounts = parseAdditionalHomes(prefValue("additionalCodexHomes")).flatMap((codexHome, homeIndex) =>
      listCodexOAuthAccounts({ codexHome }).map((account) => ({
        ...account,
        id: `codex-home-${homeIndex}-${account.id}`,
      })),
    );

    return buildCodexAccountCandidates([...defaultAccounts, ...additionalAccounts]);
  },
  fetcher: async (account) => {
    // One usage request per refresh. If the token has expired (or gets a 401), the account's auth.json
    // is read again, never written, in case the Codex CLI renewed it; the newer token is used below.
    let token = account.token;
    const result = await fetchCodexUsage(token, account.accountId, {
      userId: account.userId,
      reloadAccount: () => readRenewedCodexAccount(account),
      onRenewed: (renewed) => {
        token = renewed;
      },
    });
    if (!result.usage) return result;

    const accountKey = hashAuthKey(
      JSON.stringify([account.id, account.accountId, account.userId ?? hashAuthKey(account.token)]),
    );
    const historyKey = "codex-daily-" + accountKey;
    const hourlyKey = "codex-hourly-" + accountKey;
    const storedHistory = readSecondary<CodexTokenHistory>(historyKey);
    const storedHourly = readSecondary<CodexHourlyReads>(hourlyKey);
    const today = utcDay(new Date());
    // Re-read when the UTC day turns over too, so "Today" never shows yesterday's total.
    const historyDue =
      isSecondaryReadDue(storedHistory) ||
      (storedHistory?.value?.day !== today && utcDay(new Date(storedHistory?.at ?? 0)) !== today);
    const hourlyDue = isSecondaryReadDue(storedHourly);
    const [history, hourly] = await Promise.all([
      historyDue ? fetchCodexTokenHistory(token, account.accountId) : Promise.resolve(undefined),
      hourlyDue ? fetchCodexHourlyReads(token, account.accountId) : Promise.resolve(undefined),
    ]);

    if (historyDue) writeSecondary(historyKey, history ?? storedHistory?.value);
    const latestHistory = history ?? storedHistory?.value;
    if (latestHistory?.day === today) result.usage.tokenHistory = latestHistory;

    // Each hourly value keeps its last good read when this one fails.
    const latestHourly: CodexHourlyReads | undefined = hourlyDue
      ? {
          resetCredits: hourly?.resetCredits ?? storedHourly?.value?.resetCredits,
          displayName: hourly?.displayName ?? storedHourly?.value?.displayName,
        }
      : storedHourly?.value;
    if (hourlyDue) writeSecondary(hourlyKey, latestHourly);
    result.usage.resetCredits = mergeCodexResetCredits(result.usage.resetCredits, latestHourly?.resetCredits);
    if (latestHourly?.displayName) result.usage.displayName = latestHourly.displayName;
    return result;
  },
  resolveAccountAuthKey: (account) => [account.token, account.accountId ?? ""].join("\n"),
  noAccountsError: {
    type: "not_configured",
    message: "Codex sign-in not found. Run `codex login`, or add its CODEX_HOME under Additional Codex Homes.",
  },
});

/** All three commands share this provider set. React calls stay in a fixed order. */
export const providerHooks = {
  ollama: useOllamaUsage,
  copilot: useCopilotUsage,
  muse: useMuseUsage,
  devin: useDevinUsage,
  antigravity: useAntigravityUsage,
  claude: useClaudeAccounts,
  codex: useCodexAccounts,
  cursor: useCursorUsage,
  "opencode-go": useOpencodegoUsage,
  openrouter: useOpenRouterUsage,
} satisfies Record<AgentId, unknown>;

export function useProviderStates() {
  return {
    ollamaState: providerHooks.ollama(),
    copilotState: providerHooks.copilot(),
    museState: providerHooks.muse(),
    devinState: providerHooks.devin(),
    antigravityState: providerHooks.antigravity(),
    claudeState: providerHooks.claude(),
    codexState: providerHooks.codex(),
    cursorState: providerHooks.cursor(),
    opencodegoState: providerHooks["opencode-go"](),
    openrouterState: providerHooks.openrouter(),
  };
}
