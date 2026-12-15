import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { readEnvelopes, receive, rpc, rpcOne, runCommand, type CliTarget } from "./cli.ts";
import { CONFIG_PATH, loadConfig, readAccountUuid, readDeviceId, type Config } from "./config.ts";
import { authorKey, directConversationId, Store, type ConversationKey, type ContactRow, type GroupRow } from "./db.ts";
import { Ingester, type JsonEnvelope } from "./ingest.ts";

const CONTACT_REFRESH_MS = 6 * 60 * 60 * 1000;
/** A signal-cli receive still running after this long is assumed to hang and is killed. */
const STALE_LOCK_MS = 3 * 60 * 1000;
/** A lock without a running signal-cli, untouched for this long, belongs to a sync that was cut off. */
const ORPHAN_LOCK_MS = 15 * 1000;
/** A takeover guard this old belongs to a process that died while taking over the lock. */
const GUARD_STALE_MS = 30 * 1000;
/** A spool file whose envelopes can't be stored is retried this often, then kept in spool/…/failed. */
const MAX_INGEST_ATTEMPTS = 5;

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

function readPid(file: string): number {
  try {
    return Number(readFileSync(file, "utf8")) || 0;
  } catch {
    return 0;
  }
}

/** Kills the signal-cli receive that holds the sync lock in `dataDir`, if one is running. */
function stopReceive(dataDir: string): void {
  const pid = readPid(join(dataDir, "sync.lock", "owner"));
  if (pid > 0 && pid !== process.pid && isAlive(pid)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Exited meanwhile.
    }
  }
}

/**
 * Deletes the extension's local copy of an account in `dataDir`: stops a running receive, then removes the
 * message store, the spool of received but not yet stored messages, and the sync lock. Used when this Mac is
 * unlinked and when a different number is linked, so one account's messages never reach another's store.
 */
export function removeLocalData(dataDir: string): void {
  stopReceive(dataDir);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(join(dataDir, `signal.db${suffix}`), { force: true });
  rmSync(join(dataDir, "spool"), { recursive: true, force: true });
  rmSync(join(dataDir, "sync.lock"), { recursive: true, force: true });
}

export class NotSetUpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotSetUpError";
  }
}

interface SendResult {
  timestamp: number;
  results?: { type: string; recipientAddress?: { uuid?: string | null; number?: string | null } }[];
}

interface JsonContact {
  number?: string | null;
  uuid?: string | null;
  username?: string | null;
  name?: string | null;
  nickName?: string | null;
  isBlocked?: boolean;
  isHidden?: boolean;
  unregistered?: boolean;
  profile?: { givenName?: string | null; familyName?: string | null } | null;
}

interface JsonGroup {
  id: string;
  name?: string | null;
  isMember: boolean;
  members?: { number?: string | null; uuid?: string | null }[];
}

export interface ServiceOptions {
  /** Send read receipts (and the read sync to your other devices) when marking messages read. Default true. */
  sendReadReceipts?: boolean;
  /** Download attachments of received messages. Default true. */
  downloadAttachments?: boolean;
  /** Delete messages older than this many days after each sync; 0 or undefined keeps them forever. */
  keepDays?: number;
  /**
   * Never run signal-cli: syncing does nothing, sends and reactions only go into the local store.
   * Used by the demo mode for Store screenshots (development builds only, see src/api.ts).
   */
  offline?: boolean;
}

const NOT_IN_DEMO = "Not available in demo mode";

/** Linked devices the offline (demo) mode reports. */
const DEMO_DEVICES = [
  { id: 1, name: null, createdTimestamp: Date.UTC(2025, 2, 1), lastSeenTimestamp: Date.now() },
  { id: 2, name: "Signal Desktop", createdTimestamp: Date.UTC(2025, 5, 12), lastSeenTimestamp: Date.now() },
  { id: 3, name: "Raycast (MacBook Pro)", createdTimestamp: Date.UTC(2026, 11, 1), lastSeenTimestamp: Date.now() },
];

export interface LinkedDevice {
  id: number;
  name: string | null;
  createdAt: number | null;
  lastSeenAt: number | null;
  isThisDevice: boolean;
}

export interface SyncResult {
  /** False when another sync was already running and this one was skipped. */
  ran: boolean;
  received: number;
}

function failedRecipients(result: SendResult): string[] {
  return (result.results ?? [])
    .filter((r) => r.type !== "SUCCESS")
    .map((r) => `${r.recipientAddress?.number ?? r.recipientAddress?.uuid ?? "?"}: ${r.type}`);
}

/**
 * Throws when a send reached nobody, so nothing is stored as sent and the UI keeps the text for a retry.
 * A partial failure (some group members) is returned to the caller as a warning instead.
 */
function failedOrThrow(result: SendResult, what: string): string[] {
  const failed = failedRecipients(result);
  if (failed.length > 0 && failed.length === (result.results ?? []).length) {
    throw new Error(`${what} not delivered: ${failed.join(", ")}`);
  }
  return failed;
}

function contactName(c: JsonContact): string | null {
  const profile = [c.profile?.givenName, c.profile?.familyName].filter(Boolean).join(" ");
  return c.nickName || c.name || profile || null;
}

/**
 * Everything the extension needs from Signal, without a background process: reads come from the
 * local SQLite store, `sync()` pulls new messages with a one-shot `signal-cli receive`, and actions
 * run one-shot signal-cli JSON-RPC calls.
 */
export class SignalService {
  readonly cfg: Config;
  readonly store: Store;
  private readonly ingester: Ingester;
  private readonly target: CliTarget;
  private readonly lockDir: string;
  private readonly spoolDir: string;
  private readonly dataDir: string;
  private readonly configPath: string;
  /** Identifies this service's hold on the sync lock, so it never removes or rewrites another process's lock. */
  private readonly lockToken = randomUUID();
  private readonly options: Required<ServiceOptions>;

  constructor(dataDir: string, configPath: string = CONFIG_PATH, options: ServiceOptions = {}) {
    this.configPath = configPath;
    this.options = {
      sendReadReceipts: options.sendReadReceipts ?? true,
      downloadAttachments: options.downloadAttachments ?? true,
      keepDays: options.keepDays ?? 0,
      offline: options.offline ?? false,
    };
    try {
      this.cfg = loadConfig(configPath);
    } catch (err) {
      throw new NotSetUpError((err as Error).message);
    }
    if (!this.options.offline && !existsSync(this.cfg.signalCli)) {
      throw new NotSetUpError(
        `signal-cli not found at ${this.cfg.signalCli}. Install it with: brew install signal-cli`,
      );
    }
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    this.dataDir = dataDir;
    this.store = new Store(
      join(dataDir, "signal.db"),
      this.cfg.account,
      readAccountUuid(this.cfg) ?? null,
      join(this.cfg.signalDataDir, "attachments"),
    );
    this.ingester = new Ingester(this.store, this.cfg.signalDataDir);
    this.target = { bin: this.cfg.signalCli, account: this.cfg.account, dataDir: this.cfg.signalDataDir };
    this.lockDir = join(dataDir, "sync.lock");
    // Per account: messages received for one number are never ingested into another number's store.
    this.spoolDir = join(dataDir, "spool", this.cfg.account.replace(/[^0-9A-Za-z]/g, "_"));
  }

  close(): void {
    this.store.close();
  }

  // ---- receiving ----------------------------------------------------------------------------

  /**
   * Pulls queued messages from Signal's servers into the store. Skips if another sync is running.
   *
   * Raycast can unload a command at any moment (a menu bar command as soon as its menu closes), so every
   * step survives being cut off: signal-cli writes to a spool file and outlives us, the next sync ingests
   * spool files left behind, and a lock whose owner is gone is taken over within seconds.
   */
  async sync(): Promise<SyncResult> {
    if (this.options.offline) return { ran: true, received: 0 };
    if (!this.acquireLock()) return { ran: false, received: 0 };
    let received = 0;
    // Reported once the rest of the sync has run: a message that can't be stored or deleted for a while
    // must not hold up receipts and contact refreshes on every sync until then.
    const errors: Error[] = [];
    let aborted = false;
    try {
      const retries = new Set<string>(); // written by this sync: retried by the next one, not again now
      const before = this.ingestSpool(retries);
      const file = join(this.spoolDir, `receive-${Date.now()}.jsonl`);
      // Names the process writing this file, so no other sync ingests and deletes it while it is written.
      const writer = `${file}.pid`;
      writeFileSync(writer, String(process.pid), { mode: 0o600 });
      try {
        await receive(this.target, file, {
          ignoreAttachments: !this.options.downloadAttachments,
          onSpawn: (pid) => {
            writeFileSync(writer, String(pid));
            this.writeLockOwner(pid);
          },
        });
      } finally {
        rmSync(writer, { force: true });
        this.writeLockOwner(); // signal-cli has exited; we are ingesting
      }
      const after = this.ingestSpool(retries);
      received = before.stored + after.stored;
      if (!this.store.selfUuid) this.store.selfUuid = readAccountUuid(this.cfg) ?? null;
      this.store.setMeta("lastSyncAt", String(Date.now()));
      if (received > 0) this.store.setMeta("lastEventAt", String(Date.now()));
      const failed = before.failed + after.failed;
      if (failed > 0) {
        errors.push(
          new Error(
            `${failed} received message${failed === 1 ? "" : "s"} could not be stored (${before.error ?? after.error}). ` +
              "They are kept and retried with the next sync.",
          ),
        );
      }
    } catch (err) {
      // Receiving failed (offline, outdated signal-cli): the steps below would fail the same way.
      aborted = true;
      errors.push(toError(err));
    } finally {
      // Also when receiving failed: expired messages must not outlive their timer.
      const purgeError = this.purge();
      this.releaseLock();
      if (purgeError) errors.push(purgeError);
    }
    this.store.setMeta("lastSyncError", errors.map((e) => e.message).join(" "));
    if (!aborted) await this.afterReceive(errors);
    if (errors.length > 0) {
      const [first, ...rest] = errors;
      for (const e of rest) first.message += ` ${e.message}`;
      throw first;
    }
    return { ran: true, received };
  }

  /** Sends queued receipts and keeps contacts current. Runs outside the lock: the next sync needn't wait. */
  private async afterReceive(errors: Error[]): Promise<void> {
    await this.flushReceipts().catch(() => undefined); // failed receipts stay queued
    try {
      if (!this.store.getMeta("initialSyncRequested")) {
        // Ask the phone for contacts and groups; they arrive with the next receive.
        await rpcOne(this.target, "sendSyncRequest");
        this.store.setMeta("initialSyncRequested", String(Date.now()));
      } else if (Date.now() - Number(this.store.getMeta("contactsRefreshedAt") ?? 0) > CONTACT_REFRESH_MS) {
        await this.refreshContacts();
      }
    } catch (err) {
      errors.push(toError(err));
      this.store.setMeta("lastSyncError", errors.map((e) => e.message).join(" "));
    }
  }

  /**
   * Ingests every spool file signal-cli has finished writing, oldest first, then deletes it. Needs the lock.
   * Envelopes that can't be stored (e.g. the database is busy) are written to a retry file first, so a failure
   * never loses messages that signal-cli has already removed from Signal's servers.
   */
  private ingestSpool(retries: Set<string>): { stored: number; failed: number; error?: string } {
    let stored = 0;
    let failed = 0;
    let error: string | undefined;
    const files = existsSync(this.spoolDir)
      ? readdirSync(this.spoolDir)
          .filter((f) => f.endsWith(".jsonl"))
          .sort()
      : [];
    for (const name of files) {
      if (retries.has(name)) continue;
      const file = join(this.spoolDir, name);
      const writer = readPid(`${file}.pid`);
      if (writer > 0 && isAlive(writer)) continue; // a receive is still writing it
      const retry: JsonEnvelope[] = [];
      for (const env of readEnvelopes(file)) {
        try {
          this.ingester.handle(env);
          stored++;
        } catch (err) {
          retry.push(env);
          error ??= (err as Error).message;
        }
      }
      if (retry.length > 0) {
        failed += retry.length;
        const attempt = Number(/\.try(\d+)\.jsonl$/.exec(name)?.[1] ?? 0) + 1;
        const base = name.replace(/(\.try\d+)?\.jsonl$/, "");
        const target =
          attempt >= MAX_INGEST_ATTEMPTS
            ? join(this.spoolDir, "failed", `${base}.jsonl`)
            : join(this.spoolDir, `${base}.try${attempt}.jsonl`);
        mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
        retries.add(basename(target));
        writeFileSync(target, retry.map((envelope) => JSON.stringify({ envelope }) + "\n").join(""), { mode: 0o600 });
      }
      // Ingesting is idempotent, so a file read again after a crash right here does no harm.
      for (const f of [file, `${file}.err`, `${file}.pid`]) rmSync(f, { force: true });
      this.writeLockOwner(); // keeps the lock fresh during a long ingest
    }
    return { stored, failed, error };
  }

  /**
   * Takes the sync lock (a directory, created atomically). A stale lock is taken over under a second
   * mkdir guard, so two processes can never both remove it and each believe they hold the new one.
   */
  private acquireLock(): boolean {
    mkdirSync(this.spoolDir, { recursive: true, mode: 0o700 });
    if (this.createLock()) return true;
    const guard = `${this.lockDir}.takeover`;
    try {
      mkdirSync(guard);
    } catch {
      // Another process is taking over right now, or died doing so: clear that, take over next time.
      try {
        if (Date.now() - statSync(guard).mtimeMs > GUARD_STALE_MS) rmSync(guard, { recursive: true, force: true });
      } catch {
        // Gone meanwhile.
      }
      return false;
    }
    try {
      if (!this.lockIsStale()) return false;
      rmSync(this.lockDir, { recursive: true, force: true });
      return this.createLock();
    } catch {
      return false;
    } finally {
      rmSync(guard, { recursive: true, force: true });
    }
  }

  private createLock(): boolean {
    try {
      mkdirSync(this.lockDir);
    } catch {
      return false;
    }
    writeFileSync(join(this.lockDir, "token"), this.lockToken);
    this.writeLockOwner();
    return true;
  }

  private holdsLock(): boolean {
    try {
      return readFileSync(join(this.lockDir, "token"), "utf8") === this.lockToken;
    } catch {
      return false;
    }
  }

  /**
   * Records who holds the lock: the pid of a running signal-cli receive, or nobody while this process works
   * on its own. Rewriting it also refreshes the lock's age. Does nothing once the lock was taken over.
   */
  private writeLockOwner(pid?: number): void {
    if (!this.holdsLock()) return;
    try {
      writeFileSync(join(this.lockDir, "owner"), pid === undefined ? "" : String(pid));
    } catch {
      // Taken over meanwhile.
    }
  }

  /**
   * A lock is stale when its signal-cli has exited and its owner hasn't touched it for ORPHAN_LOCK_MS: the
   * command was unloaded mid-sync. A signal-cli that runs past STALE_LOCK_MS is killed.
   */
  private lockIsStale(): boolean {
    const ownerFile = join(this.lockDir, "owner");
    const hasOwner = existsSync(ownerFile);
    const age = Date.now() - statSync(hasOwner ? ownerFile : this.lockDir).mtimeMs;
    const pid = hasOwner ? readPid(ownerFile) : 0;
    if (pid > 0 && isAlive(pid)) {
      if (age <= STALE_LOCK_MS) return false;
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Exited meanwhile.
      }
      return true;
    }
    return age > ORPHAN_LOCK_MS;
  }

  /**
   * Deletes disappearing messages whose timer ran out and, with "Keep messages" set, older messages.
   * Returns the error instead of throwing, so the caller still releases the lock and can report it.
   */
  private purge(): Error | undefined {
    try {
      this.store.purgeExpired();
      if (this.options.keepDays > 0) this.store.purgeOlderThan(Date.now() - this.options.keepDays * 86_400_000);
      return undefined;
    } catch (err) {
      return new Error(
        `Expired or old messages could not be deleted: ${(err as Error).message}. Deleting is retried with the next sync.`,
      );
    }
  }

  /** Releases the lock only if it is still ours. */
  private releaseLock(): void {
    if (this.holdsLock()) rmSync(this.lockDir, { recursive: true, force: true });
  }

  async refreshContacts(): Promise<void> {
    if (this.options.offline) return;
    const [contactsOut, groupsOut] = await rpc(this.target, [
      { method: "listContacts", params: { allRecipients: true } },
      { method: "listGroups" },
    ]);
    if (!contactsOut.ok) throw contactsOut.error;
    if (!groupsOut.ok) throw groupsOut.error;
    const rows: (ContactRow & { isContact: boolean })[] = [];
    for (const c of contactsOut.result as JsonContact[]) {
      if (!c.uuid && !c.number) continue;
      rows.push({
        key: authorKey(c.uuid, c.number),
        uuid: c.uuid ?? null,
        number: c.number ?? null,
        username: c.username ?? null,
        name: contactName(c),
        isContact: !!(c.name || c.nickName) && !c.isBlocked && !c.isHidden && !c.unregistered,
      });
    }
    this.store.replaceContacts(rows);
    const groups: GroupRow[] = (groupsOut.result as JsonGroup[]).map((g) => ({
      id: g.id,
      name: g.name ?? null,
      isMember: g.isMember,
      members: (g.members ?? []).map((m) => ({ uuid: m.uuid ?? null, number: m.number ?? null })),
    }));
    this.store.replaceGroups(groups);
    this.store.setMeta("contactsRefreshedAt", String(Date.now()));
  }

  // ---- reads --------------------------------------------------------------------------------

  health() {
    return {
      ok: !this.store.getMeta("lastSyncError"),
      account: this.cfg.account,
      uuid: this.store.selfUuid,
      signalCli: this.cfg.signalCli,
      lastSyncAt: Number(this.store.getMeta("lastSyncAt") ?? 0) || null,
      lastSyncError: this.store.getMeta("lastSyncError") || null,
      lastEventAt: Number(this.store.getMeta("lastEventAt") ?? 0) || null,
      contactsRefreshedAt: Number(this.store.getMeta("contactsRefreshedAt") ?? 0) || null,
      unread: this.store.unreadTotal(),
      syncRunning: existsSync(this.lockDir),
      configPath: this.configPath,
      signalDataDir: this.cfg.signalDataDir,
    };
  }

  conversations(unreadOnly = false) {
    return this.store.listConversations({ unreadOnly, limit: 500 });
  }

  messages(conversationId: string, before?: number, limit = 50) {
    return this.store.listMessages(conversationId, { before, limit });
  }

  recipients() {
    return this.store.listRecipients();
  }

  unread() {
    const conversations = new Map(
      this.store.listConversations({ unreadOnly: true, limit: 1000 }).map((c) => [c.id, c]),
    );
    return this.store.listUnreadMessages().map((m) => {
      const c = conversations.get(m.conversationId as string);
      return { ...m, conversation: c ? { id: c.id, name: c.name, type: c.type, number: c.number } : null };
    });
  }

  // ---- actions ------------------------------------------------------------------------------

  /** Resolves a conversation id (u:/n:/g:) to signal-cli recipient parameters. */
  private recipientParams(conversationId: string): { params: Record<string, unknown>; conv: ConversationKey } {
    const known = this.store.getConversation(conversationId);
    const [kind, ...rest] = conversationId.split(":");
    const value = rest.join(":");
    if (!value || !["u", "n", "g"].includes(kind)) throw new Error(`invalid conversation id ${conversationId}`);
    if (kind === "g")
      return { params: { groupId: value }, conv: known ?? { id: conversationId, type: "group", groupId: value } };
    const uuid = kind === "u" ? value : (known?.peerUuid ?? null);
    const number = kind === "n" ? value : (known?.peerNumber ?? null);
    const conv: ConversationKey = known ?? {
      id: directConversationId(uuid, number),
      type: "direct",
      peerUuid: uuid,
      peerNumber: number,
    };
    if (this.store.isSelf(uuid, number)) return { params: { noteToSelf: true }, conv };
    return { params: { recipient: [value] }, conv };
  }

  async send(opts: {
    conversationId: string;
    message: string;
    attachments?: string[];
    quote?: { authorKey: string; timestamp: number; text: string | null };
  }): Promise<{ timestamp: number; failed: string[] }> {
    const attachments = opts.attachments ?? [];
    for (const a of attachments) {
      if (!existsSync(a) || !statSync(a).isFile()) throw new Error(`Attachment is not a readable file: ${a}`);
    }
    if (!opts.message.trim() && attachments.length === 0) throw new Error("Nothing to send");
    const { params, conv } = this.recipientParams(opts.conversationId);
    const rpcParams: Record<string, unknown> = { ...params, message: opts.message };
    if (attachments.length > 0) rpcParams.attachments = attachments;
    if (opts.quote) {
      rpcParams.quoteTimestamp = opts.quote.timestamp;
      rpcParams.quoteAuthor = opts.quote.authorKey;
      if (opts.quote.text) rpcParams.quoteMessage = opts.quote.text;
    }
    let result: SendResult;
    let expiresIn: number | undefined;
    if (this.options.offline) {
      result = { timestamp: Date.now(), results: [] };
    } else {
      // signal-cli applies the chat's disappearing-message timer itself; ask it for the timer in the same
      // run, so our copy of the message expires too.
      const timer = this.timerRequest(params);
      const [sent, timerOut] = await rpc(this.target, [
        { method: "send", params: rpcParams },
        ...(timer ? [timer] : []),
      ]);
      if (!sent.ok) throw sent.error;
      result = sent.result as SendResult;
      if (timer && timerOut?.ok) expiresIn = timer.read(timerOut.result);
    }
    const failed = failedOrThrow(result, "Message");
    expiresIn ??= this.store.lastExpiresIn(conv.id);
    const quoteKey = opts.quote?.authorKey;
    this.store.tx(() => {
      this.store.upsertConversation(conv);
      this.store.insertMessage({
        conversationId: conv.id,
        authorUuid: this.store.selfUuid,
        authorNumber: this.store.selfNumber,
        sentAt: result.timestamp,
        outgoing: true,
        body: opts.message || null,
        quote:
          opts.quote && quoteKey
            ? {
                timestamp: opts.quote.timestamp,
                authorUuid: quoteKey.includes("-") ? quoteKey : null,
                authorNumber: quoteKey.startsWith("+") ? quoteKey : null,
                text: opts.quote.text,
              }
            : null,
        attachments: attachments.map((p) => ({
          id: null,
          contentType: "application/octet-stream",
          filename: basename(p),
          size: statSync(p).size,
          width: null,
          height: null,
          caption: null,
          path: p,
        })),
        sticker: false,
        expiresIn,
        read: true,
      });
    });
    return { timestamp: result.timestamp, failed };
  }

  /** The request that reads a chat's disappearing-message timer (seconds) from signal-cli, if it has one. */
  private timerRequest(
    params: Record<string, unknown>,
  ): { method: string; params: Record<string, unknown>; read: (result: unknown) => number | undefined } | undefined {
    const timerOf = (x: { messageExpirationTime?: number } | undefined) =>
      typeof x?.messageExpirationTime === "number" ? x.messageExpirationTime : undefined;
    if (typeof params.groupId === "string") {
      const id = params.groupId;
      return {
        method: "listGroups",
        params: {},
        read: (r) => timerOf((r as (JsonGroup & { messageExpirationTime?: number })[]).find((g) => g.id === id)),
      };
    }
    const recipient = (params.recipient as string[] | undefined)?.[0];
    if (!recipient) return undefined;
    return {
      method: "listContacts",
      params: { allRecipients: true },
      read: (r) =>
        timerOf(
          (r as (JsonContact & { messageExpirationTime?: number })[]).find(
            (c) => c.uuid === recipient || c.number === recipient,
          ),
        ),
    };
  }

  async react(opts: {
    conversationId: string;
    targetAuthorKey: string;
    targetTimestamp: number;
    emoji: string;
    remove?: boolean;
  }): Promise<{ timestamp: number; failed: string[] }> {
    const { params } = this.recipientParams(opts.conversationId);
    const result: SendResult = this.options.offline
      ? { timestamp: Date.now(), results: [] }
      : await rpcOne<SendResult>(this.target, "sendReaction", {
          ...params,
          emoji: opts.emoji,
          targetAuthor: opts.targetAuthorKey,
          targetTimestamp: opts.targetTimestamp,
          remove: opts.remove === true,
        });
    const failed = failedOrThrow(result, "Reaction");
    const t = opts.targetAuthorKey;
    this.store.setReaction(
      {
        authorUuid: t.includes("-") ? t : null,
        authorNumber: t.startsWith("+") ? t : null,
        sentAt: opts.targetTimestamp,
      },
      authorKey(this.store.selfUuid, this.store.selfNumber),
      opts.emoji,
      opts.remove === true,
    );
    return { timestamp: result.timestamp, failed };
  }

  /**
   * Marks a conversation read locally, then sends read receipts (which also sync to your other devices).
   * Receipts that can't be sent stay queued and are retried by the next markRead or sync; `errors` says why.
   */
  async markRead(conversationId: string): Promise<{ marked: number; errors: string[] }> {
    const marked = this.store.tx(() => this.store.markConversationRead(conversationId));
    if (!this.options.sendReadReceipts || this.options.offline) return { marked: marked.length, errors: [] };
    this.store.queueReceipts(marked.filter((m) => !this.store.isSelf(m.authorKey, m.authorKey)));
    return { marked: marked.length, errors: await this.flushReceipts() };
  }

  /** Sends the queued read receipts in one signal-cli run. Returns one error per sender still waiting. */
  async flushReceipts(): Promise<string[]> {
    if (this.options.offline) return [];
    if (!this.options.sendReadReceipts) {
      // Turned off since these were queued: never send them, not even if receipts are turned on again later.
      this.store.clearPendingReceipts();
      return [];
    }
    const pending = this.store.pendingReceipts();
    if (pending.size === 0) return [];
    const authors = [...pending.keys()];
    let outcomes: Awaited<ReturnType<typeof rpc>>;
    try {
      outcomes = await rpc(
        this.target,
        authors.map((author) => ({
          method: "sendReceipt",
          params: { recipient: author, targetTimestamp: pending.get(author), type: "read" },
        })),
      );
    } catch (err) {
      for (const a of authors) this.store.settleReceipts(a, pending.get(a)!, false);
      return [(err as Error).message];
    }
    const errors: string[] = [];
    outcomes.forEach((o, i) => {
      this.store.settleReceipts(authors[i], pending.get(authors[i])!, o.ok);
      if (!o.ok) errors.push(`${authors[i]}: ${o.error.message}`);
    });
    return errors;
  }

  // ---- account and devices ---------------------------------------------------------------------

  /** All devices of the account (the phone is id 1); needs a network round trip. */
  async listDevices(): Promise<LinkedDevice[]> {
    if (this.options.offline) {
      return DEMO_DEVICES.map((d) => ({
        id: d.id,
        name: d.name,
        createdAt: d.createdTimestamp,
        lastSeenAt: d.lastSeenTimestamp,
        isThisDevice: d.id === 3,
      }));
    }
    const devices = await rpcOne<
      { id: number; name?: string | null; createdTimestamp?: number; lastSeenTimestamp?: number }[]
    >(this.target, "listDevices");
    const own = readDeviceId(this.cfg);
    return devices.map((d) => ({
      id: d.id,
      name: d.name ?? null,
      createdAt: d.createdTimestamp ?? null,
      lastSeenAt: d.lastSeenTimestamp ?? null,
      isThisDevice: d.id === own,
    }));
  }

  /** Renames this linked device as shown on the phone under Linked devices. */
  async renameDevice(name: string): Promise<void> {
    if (this.options.offline) throw new Error(NOT_IN_DEMO);
    if (!name.trim()) throw new Error("The device name can't be empty");
    await rpcOne(this.target, "updateAccount", { deviceName: name.trim() });
  }

  /**
   * Stops message delivery to this device and deletes its keys, the config and the message store.
   * A linked device can't remove itself from the account: the entry stays on the phone until removed there.
   * Returns the unregister error, if any; local data is deleted regardless.
   */
  async unlink(): Promise<{ unregisterError?: string }> {
    if (this.options.offline) throw new Error(NOT_IN_DEMO);
    // A running receive holds signal-cli's account lock and would keep writing to the spool.
    stopReceive(this.dataDir);
    let unregisterError: string | undefined;
    try {
      await runCommand(this.target, ["unregister"]);
    } catch (err) {
      unregisterError = (err as Error).message;
    }
    await runCommand(this.target, ["deleteLocalAccountData", "--ignore-registered"]);
    this.store.close();
    removeLocalData(this.dataDir);
    rmSync(this.configPath, { force: true });
    return { unregisterError };
  }
}
