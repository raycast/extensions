import { Cache, environment, getPreferenceValues, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useRef, useState } from "react";

import type { AccountsState, AccountUsageState } from "../accounts/types.ts";
import { updateHistory, type History, type Observation } from "./pace.ts";
import type { UsageCardRow } from "./usage-card.ts";
import { isOpenCodeActiveToken } from "./opencode-active.ts";
import type { CredentialCheck } from "./credential-check.ts";
import type { UsageState } from "./types.ts";
import {
  hashAuthKey,
  hashAccountAuthKeys,
  hasLastingFailure,
  isPayloadFresh,
  isPassingFailure,
  nextCheckAt,
  parseAttempt,
  recordAttempt,
  refreshOutcome,
  cacheReadTtl,
  parseCachedPayload,
} from "./usage-cache.ts";
import type { CachedUsagePayload, CheckAttempt, RefreshOutcome } from "./usage-cache.ts";
import { formatClock } from "./format.ts";

// Versioned namespace: bump the suffix whenever the persisted payload shape
// changes so entries written by older extension versions read as cache misses.
const usageCache = new Cache({ namespace: "model-usage-ttl-v5" });

const paceCache = new Cache({ namespace: "quota-samples-v1" });

type Observe<T> = (usage: T, now: number) => Observation;

function record<T>(agentId: string, usage: T, observe: Observe<T>, scope: string, now: number): UsageCardRow[] {
  const { identity, meters, rows = [] } = observe(usage, now);
  try {
    const key = hashAuthKey(
      JSON.stringify([agentId, agentId === "codex" || agentId === "claude" ? scope : undefined, identity || scope]),
    );
    const raw = paceCache.get(key);
    let previous: History = {};
    if (raw)
      try {
        previous = JSON.parse(raw);
      } catch {
        /* replace corrupt history */
      }
    const next = updateHistory(previous, meters, now);
    paceCache.set(key, JSON.stringify(next.history));
    return [...next.rows, ...rows];
  } catch {
    // Optional history must never hide a successful provider response.
    return rows;
  }
}

/**
 * Someone is looking: the main view, or the menu bar opened with a click. These show the cached
 * result at once and read the cache without a time limit, as scheduled runs keep it current;
 * only scheduled runs (the menu bar, Refresh Model Usage) refetch, once it is an interval old.
 */
function isInteractive(): boolean {
  if (environment.commandName === "model-usage") return true;
  return environment.commandName === "model-usage-menubar" && environment.launchType === LaunchType.UserInitiated;
}

function getTtlMs(background: boolean): number {
  const prefs = getPreferenceValues<Preferences>();
  // 3 minutes at least: a saved "1" from before keeps Claude's usage checks from being rate limited.
  const minutes = Math.max(3, Number(prefs.backgroundRefreshInterval ?? "3") || 3);
  return cacheReadTtl(minutes * 60_000, background);
}

// One snapshot per sign-in slot. A failure replaces the old snapshot unless it carries a held reading.
function readDisplayPayload<TUsage, TError>(key: string): CachedUsagePayload<TUsage, TError> | undefined {
  return parseCachedPayload<TUsage, TError>(usageCache.get(key + "-display"));
}

function readAttempt(key: string): CheckAttempt | undefined {
  return parseAttempt(usageCache.get(`${key}-attempt`));
}

function writeAttempt(key: string, attempt: CheckAttempt): void {
  usageCache.set(`${key}-attempt`, JSON.stringify(attempt));
}

/** The provider asked us to wait (Retry-After) and the wait isn't over: even ⌘R doesn't ask again. */
function waitAskedFor(key: string, authHash: string): number | undefined {
  const attempt = readAttempt(key);
  if (!attempt?.retryAt || attempt.authHash !== authHash || attempt.retryAt <= Date.now()) return undefined;
  return attempt.retryAt;
}

function waitHeldBack(retryAt: number) {
  return { type: "rate_limited", message: `The provider asked to wait until ${formatClock(retryAt)}.` };
}

/** One provider check can't hold up a refresh forever; running out of time counts as offline. */
const CHECK_DEADLINE_MS = 20_000;

function withDeadline<T>(work: Promise<T>, timedOut: () => T, deadlineAt: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(timedOut()), Math.max(0, deadlineAt - Date.now()));
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

const TIMED_OUT = { type: "network_error", message: "The check took too long. Try again later." };

/** Checks already running in this process, so a second refresh joins the first instead of asking twice. */
const inFlight = new Map<string, Promise<unknown>>();

function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const started = run().finally(() => inFlight.delete(key));
  inFlight.set(key, started);
  return started;
}

const FAILED = { type: "unknown", message: "Something went wrong reading usage." };

type ErrorLike = { type: string; message: string };

type FetchResult<TUsage, TError> = {
  insights?: UsageCardRow[];
  usage: TUsage | null;
  error: TError | null;
  accountVerified?: boolean;
};

type Reading<T, E> = CachedUsagePayload<T, E>;

function saveReading<T, E>(key: string, payload: Reading<T, E>): Reading<T, E> {
  usageCache.set(key + "-display", JSON.stringify(payload));
  return payload;
}

/** One account owns its retry clock, last reading and in-flight request. */
async function refreshReading<T, E extends ErrorLike>(options: {
  key: string;
  authHash: string;
  force: boolean;
  background: boolean;
  deadlineAt: number;
  fetch: () => Promise<FetchResult<T, E>>;
  observe?: (usage: T, at: number) => UsageCardRow[];
  unverified?: boolean;
}): Promise<Reading<T, E>> {
  const { key, authHash, force, background, deadlineAt, unverified } = options;
  const previous = readDisplayPayload<T, E>(key);
  const cached = previous?.authHash === authHash ? previous : undefined;
  if (previous && !cached) {
    usageCache.remove(key + "-display");
  }
  const ttl = getTtlMs(background);
  if (
    !force &&
    cached &&
    (isPayloadFresh(cached, Date.now(), ttl, authHash) || (!background && hasLastingFailure(cached)))
  ) {
    return cached;
  }
  const retryAt = waitAskedFor(key, authHash);
  if (retryAt) {
    const wait = waitHeldBack(retryAt);
    if (cached) return cached.usage === null ? cached : { ...cached, heldBack: cached.heldBack ?? wait };
    return { usage: null, error: wait as E, timestamp: Date.now(), authHash };
  }

  const prior = readAttempt(key);
  const attempt = prior?.authHash === authHash ? prior : undefined;
  const now = Date.now();
  if (!force && background && cached && attempt && now >= attempt.at && now < nextCheckAt(attempt, ttl)) return cached;

  // Coalesce only a real fetch for this exact credential, never a cache-only read.
  return once(key + ":" + authHash, async () => {
    writeAttempt(key, { at: now, authHash, failures: attempt?.failures ?? 0 });
    let result: FetchResult<T, E>;
    try {
      result = await withDeadline(options.fetch(), () => ({ usage: null, error: TIMED_OUT as E }), deadlineAt);
    } catch {
      result = { usage: null, error: FAILED as E };
    }
    const timestamp = Date.now();
    // Another sign-in or logout may have superseded this request while it was in flight.
    if (readAttempt(key)?.authHash !== authHash) {
      return {
        usage: null,
        error: { type: "unknown", message: "Sign-in changed. Refresh to check again." } as E,
        timestamp,
        authHash,
      };
    }
    const payload: Reading<T, E> = {
      ...result,
      timestamp,
      authHash,
      ...(unverified && !result.accountVerified && { credentialStatus: "unverified" as const }),
    };
    if (result.usage && !result.error && options.observe) {
      payload.insights = [...options.observe(result.usage, timestamp), ...(result.insights ?? [])];
    }
    writeAttempt(key, recordAttempt(attempt, result, authHash, timestamp));
    if (cached?.usage != null && result.error && isPassingFailure(result.error)) {
      return saveReading(key, { ...cached, heldBack: { type: result.error.type, message: result.error.message } });
    }
    return saveReading(key, payload);
  });
}

/** Both provider views show saved readings immediately. Scheduled runs await discovery. */
function useProviderReading<T, E>(
  key: string,
  enabled: boolean,
  load: (force: boolean, background: boolean) => Promise<Reading<T, E>>,
) {
  const [initial] = useState(() => (enabled && isInteractive() ? readDisplayPayload<T, E>(key) : undefined));
  const manual = useRef(false);
  const check = useCallback(() => {
    const force = manual.current;
    manual.current = false;
    return load(force, !isInteractive());
  }, [load]);
  const request = usePromise(check, [], { execute: enabled });

  async function revalidate(): Promise<RefreshOutcome> {
    if (!enabled) return {};
    manual.current = true;
    return refreshOutcome(await request.revalidate());
  }

  return {
    payload: enabled ? (request.data ?? initial) : undefined,
    isLoading: enabled && request.isLoading,
    revalidate,
  };
}

export function createUsageHook<TUsage, TError extends ErrorLike>(
  options: {
    agentId: string;
    observe?: Observe<TUsage>;

    resolveAuthKey?: () => Promise<string>;
    credentials?: {
      check: () => Promise<CredentialCheck>;
      error: (message: string) => TError;
    };
  } & (
    | { fetcher: (authKey: string) => Promise<FetchResult<TUsage, TError>>; resolveRequest?: never }
    | {
        /** Capture credentials once when the request needs more than an API key. */
        resolveRequest: () => Promise<{ key: string; fetch: () => Promise<FetchResult<TUsage, TError>> }>;
        fetcher?: never;
      }
  ),
) {
  const { agentId, resolveAuthKey, credentials, observe } = options;

  async function load(force = false, background = true): Promise<Reading<TUsage, TError>> {
    const deadlineAt = Date.now() + CHECK_DEADLINE_MS;
    const discover = async () => {
      const check = await credentials?.check().catch((): CredentialCheck => ({ status: "unverified" }));
      if (options.resolveRequest) return { check, ...(await options.resolveRequest()) };
      const key = check?.status === "authenticated" ? check.key : ((await resolveAuthKey?.()) ?? "");
      return { check, key, fetch: () => options.fetcher(key) };
    };
    const discovery = await withDeadline(
      discover().catch(() => null),
      () => null,
      deadlineAt,
    );
    if (!discovery) return { usage: null, error: TIMED_OUT as TError, timestamp: Date.now(), authHash: "" };
    const { check, key, fetch } = discovery;
    const authHash = hashAuthKey(key);
    if (check?.status === "signed_out" && credentials) {
      usageCache.remove(agentId + "-attempt");
      return saveReading<TUsage, TError>(agentId, {
        usage: null,
        error: credentials.error("Signed out. Log in to this provider and refresh."),
        timestamp: Date.now(),
        authHash,
      });
    }
    const unverified = check?.status === "unverified";
    if (unverified && !force) {
      const cached = readDisplayPayload<TUsage, TError>(agentId);
      if (cached && isPayloadFresh(cached, Date.now(), getTtlMs(background), cached.authHash)) {
        return cached.accountVerified ? cached : { ...cached, credentialStatus: "unverified" };
      }
    }
    return refreshReading({
      key: agentId,
      authHash,
      force,
      background,
      deadlineAt,
      unverified,
      fetch,
      observe: observe ? (usage, at) => record(agentId, usage, observe, authHash, at) : undefined,
    });
  }

  function useUsage(enabled = true): UsageState<TUsage, TError> {
    const { payload, isLoading, revalidate } = useProviderReading(agentId, enabled, load);
    return {
      isLoading: isLoading && payload?.usage == null && payload?.error == null,
      usage: payload?.usage ?? null,
      error: payload?.error ?? null,
      revalidate,
      insights: payload?.insights,
      credentialStatus: payload?.credentialStatus,
      heldBack: payload?.heldBack,
      lastFetchedAt: payload?.timestamp,
    };
  }

  return Object.assign(useUsage, { refresh: load });
}

/** Account row shape persisted to the cache, without the token. */
type PersistedAccountRow<TUsage, TError> = {
  accountId: string;
  fetchedAt?: number;
  insights?: UsageCardRow[];
  activityDir?: string;
  label: string;
  usage: TUsage | null;
  error: TError | null;
  isOpenCodeActive: boolean;
  /** A rate limit or network error that kept this row's earlier numbers. */
  heldBack?: ErrorLike;
};

/** Only display fields leave discovery. Credentials stay in the request closure. */
export function createAccountsHook<
  TUsage,
  TError extends ErrorLike,
  TAccount extends { id: string; label: string; token: string },
>(options: {
  agentId: string;
  getAccounts: () => Promise<TAccount[]>;
  observe?: Observe<TUsage>;
  activityDir?: (account: TAccount) => string | undefined;
  scope?: (account: TAccount) => string;
  fetcher: (account: TAccount) => Promise<FetchResult<TUsage, TError>>;
  resolveAccountAuthKey?: (account: TAccount) => string;
  openCodeKey?: string;
  noAccountsError: TError;
}) {
  const { agentId, getAccounts, fetcher, resolveAccountAuthKey, openCodeKey, noAccountsError } = options;
  const cacheKey = `${agentId}-accounts`;

  type Row = PersistedAccountRow<TUsage, TError>;
  type Payload = CachedUsagePayload<Row[], TError>;
  let latestLoad = 0;

  async function load(force = false, background = true): Promise<Payload> {
    const deadlineAt = Date.now() + CHECK_DEADLINE_MS;
    const generation = ++latestLoad;
    const accounts = await withDeadline(
      getAccounts().catch(() => null),
      () => null,
      deadlineAt,
    );
    const readingKey = (id: string) => cacheKey + "-" + hashAuthKey(id);
    const previous = readDisplayPayload<Row[], TError>(cacheKey);
    if (accounts && generation === latestLoad) {
      const active = new Set(accounts.map((a) => a.id));
      for (const old of previous?.usage ?? []) {
        if (active.has(old.accountId)) continue;
        usageCache.remove(readingKey(old.accountId) + "-display");
        usageCache.remove(readingKey(old.accountId) + "-attempt");
      }
    }
    const identify = (account: TAccount) =>
      JSON.stringify([account.id, resolveAccountAuthKey?.(account) ?? account.token]);
    const authHash = hashAccountAuthKeys(accounts ?? [], identify);
    const rows: Row[] = await Promise.all(
      (accounts ?? []).map(async (account): Promise<Row> => {
        const observe = options.observe;
        const reading = await refreshReading<TUsage, TError>({
          key: readingKey(account.id),
          authHash: hashAuthKey(identify(account)),
          force,
          background,
          deadlineAt,
          fetch: () => fetcher(account),
          observe: observe
            ? (usage, at) => record(agentId, usage, observe, options.scope?.(account) ?? account.id, at)
            : undefined,
        });
        return {
          accountId: account.id,
          label: account.label,
          activityDir: options.activityDir?.(account),
          usage: reading.usage,
          error: reading.error,
          heldBack: reading.heldBack,
          insights: reading.insights,
          fetchedAt: reading.timestamp,
          isOpenCodeActive: openCodeKey ? isOpenCodeActiveToken(account.token, openCodeKey) : false,
        };
      }),
    );
    if (!rows.length)
      rows.push({
        accountId: "none",
        label: "Default",
        usage: null,
        error: accounts ? noAccountsError : (TIMED_OUT as TError),
        isOpenCodeActive: false,
      });
    const payload: Payload = { usage: rows, error: null, timestamp: Date.now(), authHash };
    if (accounts && generation === latestLoad) usageCache.set(cacheKey + "-display", JSON.stringify(payload));
    return payload;
  }

  function useAccounts(enabled = true): AccountsState<TUsage, TError> {
    const { payload, isLoading, revalidate } = useProviderReading(cacheKey, enabled, load);
    const rows = payload?.usage ?? [];
    const accounts: AccountUsageState<TUsage, TError>[] = rows.map((row) => ({
      accountId: row.accountId,
      activityDir: row.activityDir,
      insights: row.insights,
      label: row.label,
      usage: row.usage,
      error: row.error,
      isOpenCodeActive: row.isOpenCodeActive,
      heldBack: row.heldBack ?? undefined,
      isLoading: false,
      revalidate,
      lastFetchedAt: row.fetchedAt ?? payload?.timestamp,
    }));

    return {
      accounts,
      isLoading: isLoading && rows.length === 0,
      revalidate,
    };
  }

  return Object.assign(useAccounts, { refresh: load });
}
