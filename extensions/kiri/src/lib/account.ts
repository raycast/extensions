import { LocalStorage } from "@raycast/api";
import { ApiError, KiriApi, type MeResponse } from "./api";
import { withStateLock } from "./lock";
import { flushQueue, markHistory, newId, type QueueItem } from "./queue";
import {
  type Connection,
  getConnection,
  getHistory,
  getPendingConnect,
  getQueue,
  type PendingConnect,
  setConnection,
  setHistory,
  setPendingConnect,
  setQueue,
} from "./storage";

/** /api/device/me is loaded again after this long (plan and sounds can change on the site). */
const ME_MAX_AGE = 6 * 60 * 60 * 1000;
/** Extra wait after the server asks to poll more slowly (RFC 8628). */
const SLOW_DOWN_MS = 5000;

/**
 * Under the state lock: forget connection `connectionId` and the blocks queued for it. History
 * stays (those blocks become local). A newer connection is never touched.
 */
async function forgetConnectionLocked(connectionId: string): Promise<void> {
  const current = await getConnection();
  if (current?.connectionId === connectionId) await setConnection(null);
  const queue = await getQueue();
  const dropped = queue.filter((q) => q.connectionId === connectionId).map((q) => q.body.client_block_id);
  if (dropped.length === 0) return;
  await setQueue(queue.filter((q) => q.connectionId !== connectionId));
  await setHistory(markHistory(await getHistory(), dropped, "local"));
}

/** Forget connection `connectionId` on this Mac (only that one), and the blocks queued for it. */
export function forgetConnection(connectionId: string): Promise<void> {
  return withStateLock(() => forgetConnectionLocked(connectionId));
}

/** Disconnect: revoke the token on Kiri (best effort), then forget it here. */
export async function disconnect(): Promise<void> {
  const c = await getConnection();
  if (!c) return;
  try {
    await new KiriApi(c.token).revoke();
  } catch {
    // Offline or already revoked: forget it locally anyway. It can also be removed on the site.
  }
  await forgetConnection(c.connectionId);
}

/**
 * Load the account's plan and sounds. Forgets the connection when Kiri no longer accepts it.
 * The reply only applies to the connection it was asked for: if the user disconnected or
 * connected again while it loaded, the stored connection is left as it is.
 */
export async function refreshMe(force = false): Promise<Connection | null> {
  const c = await getConnection();
  if (!c) return null;
  if (!force && c.me && Date.now() - c.meAt < ME_MAX_AGE) return c;
  let me: MeResponse;
  try {
    me = await new KiriApi(c.token).me();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      await forgetConnection(c.connectionId);
      return getConnection();
    }
    return (await getConnection()) ?? null;
  }
  return withStateLock(async () => {
    const current = await getConnection();
    if (current?.connectionId !== c.connectionId) return current;
    const next: Connection = {
      ...current,
      me,
      account: me.account.name || me.account.emailHint ? me.account : current.account,
      meAt: Date.now(),
    };
    await setConnection(next);
    return next;
  });
}

/** Background retries of the queue are at most this often. */
const RETRY_EVERY_MS = 60 * 1000;

/**
 * Send the queued blocks of the current connection. Never throws. `background` waits a minute
 * between tries. The queue is read and written under the state lock, the requests are sent outside
 * it, and the result is applied against the queue as it is then: blocks queued meanwhile are kept,
 * and if the connection changed while sending, the new connection's blocks are never dropped and a
 * 401 for the old token never removes the new connection.
 */
export async function flush(background = false): Promise<{ sentIds: string[]; kirisEarned: number }> {
  const none = { sentIds: [], kirisEarned: 0 };
  try {
    const claim = await withStateLock(async () => {
      const c = await getConnection();
      if (!c) return null;
      const mine = (await getQueue()).filter((q) => q.connectionId === c.connectionId);
      if (mine.length === 0) return null;
      if (background) {
        const last = Number((await LocalStorage.getItem<string>("last-flush")) ?? 0);
        if (Date.now() - last < RETRY_EVERY_MS) return null;
      }
      await LocalStorage.setItem("last-flush", String(Date.now()));
      return { connection: c, mine };
    });
    if (!claim) return none;
    const { connection: c, mine } = claim;
    // Kiri treats a repeated client_block_id as the same block, so two commands sending at once is safe.
    const api = new KiriApi(c.token);
    const result = await flushQueue(mine, (body) => api.postFocusSession(body));

    await withStateLock(async () => {
      const current = await getConnection();
      const handled = new Set(mine.map((q) => q.body.client_block_id));
      const remaining = new Map(result.remaining.map((q) => [q.body.client_block_id, q]));
      const sent = new Set(result.sentIds);
      const next: QueueItem[] = [];
      const toLocal: string[] = [];
      for (const q of await getQueue()) {
        const id = q.body.client_block_id;
        // Blocks of an earlier connection are never sent with another connection's token.
        if (q.connectionId !== current?.connectionId) {
          toLocal.push(id);
        } else if (!handled.has(id)) {
          next.push(q); // queued while this flush was sending
        } else if (remaining.has(id)) {
          next.push(remaining.get(id) as QueueItem);
        } else if (!sent.has(id)) {
          toLocal.push(id); // Kiri refused it for good
        }
      }
      await setQueue(next);
      let history = await getHistory();
      history = markHistory(history, result.sentIds, "saved");
      history = markHistory(history, toLocal, "local");
      await setHistory(history);
      if (result.unauthorized) await forgetConnectionLocked(c.connectionId);
    });
    return { sentIds: result.sentIds, kirisEarned: result.kirisEarned };
  } catch {
    return none;
  }
}

export type ConnectStep =
  | { step: "waiting"; pending: PendingConnect }
  | { step: "done"; connection: Connection }
  | { step: "denied" }
  | { step: "expired" }
  | { step: "error"; message: string };

/** Ask Kiri for a sign-in code. The caller opens `verificationUrl` in the browser. */
export async function startConnect(): Promise<PendingConnect> {
  const start = await new KiriApi().startDevice();
  const pending: PendingConnect = {
    deviceCode: start.deviceCode,
    userCode: start.userCode,
    verificationUrl: start.verificationUrl,
    intervalMs: Math.max(1, start.intervalSeconds) * 1000,
    expiresAt: Date.now() + start.expiresInSeconds * 1000,
    lastPollAt: Date.now(),
  };
  await withStateLock(() => setPendingConnect(pending));
  return pending;
}

/** Under the state lock: where connecting stands now, from what is stored. */
async function currentStepLocked(): Promise<ConnectStep | null> {
  const pending = await getPendingConnect();
  if (pending) return { step: "waiting", pending };
  const c = await getConnection();
  return c ? { step: "done", connection: c } : null;
}

/**
 * Apply a reply to attempt `pending` only while it is still the stored attempt. When the user has
 * asked for a new code meanwhile (or cancelled), the old reply changes nothing and the current
 * state is reported instead.
 */
function settle(pending: PendingConnect, apply: () => Promise<ConnectStep>): Promise<ConnectStep | null> {
  return withStateLock(async () => {
    const current = await getPendingConnect();
    return current?.deviceCode === pending.deviceCode ? apply() : currentStepLocked();
  });
}

/**
 * Ask once whether the user has allowed this Mac on the site. Both the Connect screen and the
 * menu bar call it, so it re-reads the stored attempt and respects the poll interval.
 */
export async function pollConnect(): Promise<ConnectStep | null> {
  const claim = await withStateLock(async (): Promise<{ poll: PendingConnect } | { result: ConnectStep | null }> => {
    const pending = await getPendingConnect();
    if (!pending) return { result: await currentStepLocked() };
    const now = Date.now();
    if (now >= pending.expiresAt) {
      await setPendingConnect(null);
      return { result: { step: "expired" } };
    }
    if (now - pending.lastPollAt < pending.intervalMs) return { result: { step: "waiting", pending } };
    const claimed = { ...pending, lastPollAt: now };
    await setPendingConnect(claimed);
    return { poll: claimed };
  });
  if ("result" in claim) return claim.result;
  const pending = claim.poll;

  let poll;
  try {
    poll = await new KiriApi().pollToken(pending.deviceCode);
  } catch (err) {
    if (err instanceof ApiError && err.retryable) return withStateLock(currentStepLocked);
    return settle(pending, async () => {
      await setPendingConnect(null);
      return { step: "error", message: err instanceof ApiError ? err.message : "Something went wrong. Try again." };
    });
  }
  switch (poll.kind) {
    case "pending":
      return withStateLock(currentStepLocked);
    case "slow_down":
      return settle(pending, async () => {
        const current = (await getPendingConnect()) ?? pending;
        const slower = { ...current, intervalMs: current.intervalMs + SLOW_DOWN_MS };
        await setPendingConnect(slower);
        return { step: "waiting", pending: slower };
      });
    case "denied":
      return settle(pending, async () => {
        await setPendingConnect(null);
        return { step: "denied" };
      });
    case "expired":
      return settle(pending, async () => {
        await setPendingConnect(null);
        // Another command may have redeemed the code a moment ago.
        const c = await getConnection();
        return c ? { step: "done", connection: c } : { step: "expired" };
      });
    case "ok": {
      const token = poll.token;
      const account = poll.account;
      const accepted = await withStateLock(async () => {
        const current = await getPendingConnect();
        if (current?.deviceCode !== pending.deviceCode) return null;
        // A new connection replaces an old one; the old token is revoked on Kiri below.
        const old = await getConnection();
        if (old) await forgetConnectionLocked(old.connectionId);
        const connection: Connection = { token, connectionId: newId(), account, me: null, meAt: 0 };
        await setConnection(connection);
        await setPendingConnect(null);
        return { connection, old };
      });
      if (!accepted) {
        // The user asked for a new code meanwhile, so this sign-in is not used. Revoke it so it does not linger.
        await new KiriApi(token).revoke().catch(() => undefined);
        return withStateLock(currentStepLocked);
      }
      if (accepted.old) await new KiriApi(accepted.old.token).revoke().catch(() => undefined);
      const fresh = await refreshMe(true);
      return { step: "done", connection: fresh ?? accepted.connection };
    }
  }
}

export async function cancelConnect(): Promise<void> {
  await withStateLock(() => setPendingConnect(null));
}

/** Sounds the account may play, in Kiri's order. Without an account only brown noise plays. */
export function playableSounds(me: MeResponse | null): { key: string; label: string }[] {
  if (!me) return [{ key: "brownnoise", label: "Brown Noise" }];
  const list = me.sounds.filter((s) => s.available).map((s) => ({ key: s.key, label: s.label }));
  if (!list.some((s) => s.key === "brownnoise")) list.unshift({ key: "brownnoise", label: "Brown Noise" });
  return list;
}

export function lockedSoundCount(me: MeResponse | null): number {
  return me ? me.sounds.filter((s) => !s.available).length : 0;
}
