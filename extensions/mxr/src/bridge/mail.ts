import { setTimeout as delay } from "node:timers/promises";
import { BridgeError, BridgeTimeoutError, request } from "./client";
import type { Reply, Schemas } from "./types";

export type Account = Schemas["AccountSummaryData"];
export type OneTimeCode = Schemas["OneTimeCodeData"];

export type Address = Schemas["Address"];
export type MailRow = Schemas["MessageRowView"];
export type MessageBody = Schemas["MessageBody"];
export type ThreadLabel = Schemas["MessageLabelView"];
export type Thread = Schemas["ThreadResponse"];

export interface MailPage {
  rows: MailRow[];
  total?: number;
  nextOffset?: number;
}

type Groups = Pick<Schemas["SearchPage"], "groups" | "has_more" | "next_offset">;

export const PAGE_SIZE = 50;

export async function getAccounts(): Promise<Account[]> {
  const { accounts } = await request<Reply<"Accounts">>("/api/v1/platform/accounts");
  return accounts.filter((account) => account.enabled);
}

function page(result: Groups, total?: number): MailPage {
  return {
    rows: result.groups.flatMap((group) => group.rows),
    total,
    nextOffset: result.has_more ? (result.next_offset ?? undefined) : undefined,
  };
}

export async function getInbox(account: string | undefined, offset: number): Promise<MailPage> {
  const query = new URLSearchParams({
    lens_kind: "inbox",
    view: "threads",
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (account) query.set("account", account);
  const { mailbox } = await request<Schemas["MailboxResponse"]>(`/api/v1/mail/mailbox?${query}`);
  return page(mailbox, mailbox.counts?.total);
}

export async function searchMail(q: string, account: string | undefined, offset: number): Promise<MailPage> {
  const query = new URLSearchParams({
    q,
    mode: "lexical",
    sort: "newest",
    scope: "threads",
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (account) query.set("account", account);
  const result = await request<Schemas["SearchPage"]>(`/api/v1/mail/search?${query}`);
  return page(result, result.total);
}

export function getThread(threadId: string): Promise<Thread> {
  return request<Thread>(`/api/v1/mail/threads/${encodeURIComponent(threadId)}`);
}

export interface ReplySource {
  row: MailRow;
  body?: MessageBody;
}

export async function getReplySource(threadId: string, messageId: string): Promise<ReplySource | undefined> {
  const query = new URLSearchParams({ limit: "1", focus: messageId });
  const thread = await request<Thread>(`/api/v1/mail/threads/${encodeURIComponent(threadId)}?${query}`);
  const row = thread.messages.find((item) => item.id === messageId && item.thread_id === threadId);
  if (!row) return undefined;
  return { row, body: thread.bodies.find((entry) => entry.message_id === messageId) };
}

export async function setRead(messageIds: string[], read: boolean): Promise<void> {
  await request("/api/v1/mail/mutations/read", { body: { message_ids: messageIds, read } });
}

export async function getCodes(account?: string, limit = 5, signal?: AbortSignal): Promise<OneTimeCode[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (account) query.set("account", account);
  return (await request<Reply<"OneTimeCodes">>(`/api/v1/mail/codes?${query}`, { signal })).codes;
}

interface SyncRound {
  pending: Schemas["SyncAccountResult"][];
  refreshed: string[];
  failures: string[];
}

type AccountPoll =
  | { kind: "status"; account: Schemas["SyncAccountResult"]; sync: Reply<"SyncStatus">["sync"] }
  | { kind: "slow"; account: Schemas["SyncAccountResult"] }
  | { kind: "failed"; account: Schemas["SyncAccountResult"]; failure: string };

async function pollSyncRound(accounts: Schemas["SyncAccountResult"][], signal: AbortSignal): Promise<SyncRound> {
  const polls = await Promise.all(
    accounts.map(async (account): Promise<AccountPoll> => {
      try {
        const { sync } = await request<Reply<"SyncStatus">>(
          `/api/v1/mail/sync/status?account_id=${encodeURIComponent(account.account_id)}`,
          { signal },
        );
        return { kind: "status", account, sync };
      } catch (error) {
        if (signal.aborted) throw error;
        if (error instanceof BridgeTimeoutError) return { kind: "slow", account };
        if (error instanceof BridgeError && error.status !== undefined) {
          return { kind: "failed", account, failure: `${account.account_name}: ${error.message}` };
        }
        throw error;
      }
    }),
  );
  const round: SyncRound = { pending: [], refreshed: [], failures: [] };
  for (const poll of polls) {
    const { account } = poll;
    if (poll.kind === "slow") {
      round.pending.push(account);
      continue;
    }
    if (poll.kind === "failed") {
      round.failures.push(poll.failure);
      continue;
    }
    const { sync } = poll;
    if (sync.sync_in_progress) round.pending.push(account);
    else if (sync.last_error) round.failures.push(`${account.account_name}: ${sync.last_error}`);
    else round.refreshed.push(account.account_id);
  }
  return round;
}

export async function getFreshCodes(): Promise<OneTimeCode[]> {
  const startedAt = Date.now();
  const signal = AbortSignal.timeout(30_000);
  try {
    const { results } = await request<{ results: Schemas["SyncAccountResult"][] }>("/api/v1/mail/sync/all", {
      method: "POST",
      signal,
    });
    if (results.length === 0) throw new Error("No enabled mail accounts are available to sync.");

    const failures = results
      .filter((account) => account.result === "failed")
      .map((account) => `${account.account_name}: ${account.error ?? "sync could not start"}`);
    let pending = results.filter((account) => account.result !== "failed");
    if (pending.length === 0) throw new Error(failures.join(", "));
    const refreshed = new Set<string>();

    while (true) {
      const round = await pollSyncRound(pending, signal);
      const refreshedBefore = refreshed.size;
      pending = round.pending;
      failures.push(...round.failures);
      for (const accountId of round.refreshed) refreshed.add(accountId);

      if (pending.length === 0 && failures.length === 0) {
        return await getCodes(undefined, 1, signal);
      }
      if (refreshed.size > refreshedBefore) {
        const codes = await getCodes(undefined, 1, signal);
        const [latest] = codes;
        if (latest?.current && refreshed.has(latest.account_id)) {
          const receivedAt = Date.parse(latest.received_at);
          if (receivedAt >= startedAt - 30_000 && receivedAt <= Date.now()) return codes;
        }
      }
      if (pending.length === 0) throw new Error(failures.join(", "));
      await delay(250, undefined, { signal });
    }
  } catch (error) {
    if (signal.aborted) {
      throw new BridgeError("Mail did not finish refreshing in time. Try Copy Latest Code again.");
    }
    throw new BridgeError(
      `Could not refresh mail: ${error instanceof Error ? error.message : String(error)}`,
      error instanceof BridgeError ? error.status : undefined,
      error instanceof BridgeError ? error.code : undefined,
      error instanceof BridgeError ? error.remote : false,
    );
  }
}

export interface SyncNowResult {
  outcome: "synced" | "partial" | "failed" | "no_accounts" | "still_running" | "cancelled";
  syncedCount: number;
  pendingCount: number;
  failures: string[];
}

export interface SyncNowOptions {
  signal?: AbortSignal;
  onAccountSynced?: () => void;
  timeoutMs?: number;
}

export async function syncMailNow(options: SyncNowOptions = {}): Promise<SyncNowResult> {
  if (options.signal?.aborted) {
    return { outcome: "cancelled", syncedCount: 0, pendingCount: 0, failures: [] };
  }
  const deadline = AbortSignal.timeout(options.timeoutMs ?? 30_000);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  let syncStarted = false;
  let pending: Schemas["SyncAccountResult"][] = [];
  const failures: string[] = [];
  const refreshed = new Set<string>();

  try {
    const body = await request<{ results?: Schemas["SyncAccountResult"][] }>("/api/v1/mail/sync/all", {
      method: "POST",
      signal,
    });
    if (!Array.isArray(body.results)) {
      throw new BridgeError("mxr returned an unexpected sync response.");
    }
    syncStarted = true;
    if (body.results.length === 0) {
      return { outcome: "no_accounts", syncedCount: 0, pendingCount: 0, failures: [] };
    }

    for (const account of body.results) {
      if (account.result === "failed") {
        failures.push(`${account.account_name}: ${account.error ?? "sync could not start"}`);
      } else {
        pending.push(account);
      }
    }
    if (pending.length === 0) {
      return { outcome: "failed", syncedCount: 0, pendingCount: 0, failures };
    }

    while (pending.length > 0) {
      const round = await pollSyncRound(pending, signal);
      const refreshedBefore = refreshed.size;
      pending = round.pending;
      failures.push(...round.failures);
      for (const accountId of round.refreshed) refreshed.add(accountId);
      if (refreshed.size > refreshedBefore && pending.length > 0) {
        options.onAccountSynced?.();
      }
      if (pending.length === 0) break;
      await delay(250, undefined, { signal });
    }

    if (failures.length === 0) {
      return { outcome: "synced", syncedCount: refreshed.size, pendingCount: 0, failures };
    }
    return {
      outcome: refreshed.size > 0 ? "partial" : "failed",
      syncedCount: refreshed.size,
      pendingCount: 0,
      failures,
    };
  } catch (error) {
    if (options.signal?.aborted) {
      return {
        outcome: "cancelled",
        syncedCount: refreshed.size,
        pendingCount: pending.length,
        failures,
      };
    }
    if (deadline.aborted && syncStarted) {
      return {
        outcome: "still_running",
        syncedCount: refreshed.size,
        pendingCount: pending.length,
        failures,
      };
    }
    if (deadline.aborted) {
      throw new BridgeError("mxr took too long to start syncing. Try Sync Now again.");
    }
    throw error;
  }
}

export function codeSender(code: OneTimeCode): string {
  return code.sender_host && code.sender_host.toLowerCase() !== code.sender_name.toLowerCase()
    ? `${code.sender_name} (${code.sender_host})`
    : code.sender_name;
}
