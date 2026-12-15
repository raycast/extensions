import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { readEnvelopes, receive, rpc, rpcOne, runCommand, type CliTarget } from "./cli.ts";
import { CONFIG_PATH, loadConfig, readAccountUuid, readDeviceId, type Config } from "./config.ts";
import { authorKey, directConversationId, Store, type ConversationKey, type ContactRow, type GroupRow } from "./db.ts";
import { Ingester } from "./ingest.ts";

const CONTACT_REFRESH_MS = 6 * 60 * 60 * 1000;
/** A signal-cli receive still running after this long is assumed to hang and is killed. */
const STALE_LOCK_MS = 3 * 60 * 1000;
/** A lock without a running signal-cli, untouched for this long, belongs to a sync that was cut off. */
const ORPHAN_LOCK_MS = 15 * 1000;

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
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
  private readonly dbPath: string;
  private readonly configPath: string;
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
    const dbPath = join(dataDir, "signal.db");
    this.dbPath = dbPath;
    this.store = new Store(dbPath, this.cfg.account, readAccountUuid(this.cfg) ?? null);
    this.ingester = new Ingester(this.store, this.cfg.signalDataDir);
    this.target = { bin: this.cfg.signalCli, account: this.cfg.account };
    this.lockDir = join(dataDir, "sync.lock");
    this.spoolDir = join(dataDir, "spool");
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
    try {
      received += this.ingestSpool();
      const file = join(this.spoolDir, `receive-${Date.now()}.jsonl`);
      try {
        await receive(this.target, file, {
          ignoreAttachments: !this.options.downloadAttachments,
          onSpawn: (pid) => this.writeLockOwner(pid),
        });
      } finally {
        this.writeLockOwner(); // signal-cli has exited; we are ingesting
      }
      received += this.ingestSpool();
      if (!this.store.selfUuid) this.store.selfUuid = readAccountUuid(this.cfg) ?? null;
      this.store.purgeExpired();
      if (this.options.keepDays > 0) this.store.purgeOlderThan(Date.now() - this.options.keepDays * 86_400_000);
      this.store.setMeta("lastSyncAt", String(Date.now()));
      this.store.setMeta("lastSyncError", "");
      if (received > 0) this.store.setMeta("lastEventAt", String(Date.now()));
    } catch (err) {
      this.store.setMeta("lastSyncError", (err as Error).message);
      throw err;
    } finally {
      this.releaseLock();
    }

    // Outside the lock: these don't receive messages, and the next sync shouldn't wait for them.
    try {
      if (!this.store.getMeta("initialSyncRequested")) {
        // Ask the phone for contacts and groups; they arrive with the next receive.
        await rpcOne(this.target, "sendSyncRequest");
        this.store.setMeta("initialSyncRequested", String(Date.now()));
      } else if (Date.now() - Number(this.store.getMeta("contactsRefreshedAt") ?? 0) > CONTACT_REFRESH_MS) {
        await this.refreshContacts();
      }
    } catch (err) {
      this.store.setMeta("lastSyncError", (err as Error).message);
      throw err;
    }
    return { ran: true, received };
  }

  /** Ingests every spool file signal-cli has finished writing, oldest first, then deletes it. Needs the lock. */
  private ingestSpool(): number {
    let count = 0;
    const files = existsSync(this.spoolDir)
      ? readdirSync(this.spoolDir)
          .filter((f) => f.endsWith(".jsonl"))
          .sort()
      : [];
    for (const name of files) {
      const file = join(this.spoolDir, name);
      for (const env of readEnvelopes(file)) {
        try {
          this.ingester.handle(env);
          count++;
        } catch (err) {
          console.error(`failed to ingest envelope ${env.timestamp}: ${(err as Error).message}`);
        }
      }
      // Ingesting is idempotent, so a file read again after a crash right here does no harm.
      rmSync(file, { force: true });
      rmSync(`${file}.err`, { force: true }); // left behind when the sync was cut off
    }
    return count;
  }

  private acquireLock(): boolean {
    mkdirSync(this.spoolDir, { recursive: true, mode: 0o700 });
    try {
      mkdirSync(this.lockDir);
      this.writeLockOwner();
      return true;
    } catch {
      try {
        if (this.lockIsStale()) {
          rmSync(this.lockDir, { recursive: true, force: true });
          mkdirSync(this.lockDir);
          this.writeLockOwner();
          return true;
        }
      } catch {
        // Lost a race with another process: treat as locked.
      }
      return false;
    }
  }

  /**
   * Records who holds the lock: the pid of a running signal-cli receive, or nobody while this process works
   * on its own. Rewriting it also refreshes the lock's age.
   */
  private writeLockOwner(pid?: number): void {
    try {
      writeFileSync(join(this.lockDir, "owner"), pid === undefined ? "" : String(pid));
    } catch {
      // The lock was taken over; releaseLock copes.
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
    const pid = hasOwner ? Number(readFileSync(ownerFile, "utf8")) : 0;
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

  private releaseLock(): void {
    rmSync(this.lockDir, { recursive: true, force: true });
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
    const result = this.options.offline
      ? { timestamp: Date.now(), results: [] }
      : await rpcOne<SendResult>(this.target, "send", rpcParams);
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
        expiresIn: 0,
        read: true,
      });
    });
    return { timestamp: result.timestamp, failed: failedRecipients(result) };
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
    return { timestamp: result.timestamp, failed: failedRecipients(result) };
  }

  /** Marks a conversation read locally, then sends read receipts (which also sync to your other devices). */
  async markRead(conversationId: string): Promise<{ marked: number; errors: string[] }> {
    const marked = this.store.tx(() => this.store.markConversationRead(conversationId));
    const byAuthor = new Map<string, number[]>();
    for (const m of marked) {
      if (this.store.isSelf(m.authorKey, m.authorKey)) continue;
      byAuthor.set(m.authorKey, [...(byAuthor.get(m.authorKey) ?? []), m.sentAt]);
    }
    if (byAuthor.size === 0 || !this.options.sendReadReceipts || this.options.offline) {
      return { marked: marked.length, errors: [] };
    }
    const authors = [...byAuthor.keys()];
    const outcomes = await rpc(
      this.target,
      authors.map((author) => ({
        method: "sendReceipt",
        params: { recipient: author, targetTimestamp: byAuthor.get(author), type: "read" },
      })),
    );
    const errors = outcomes.flatMap((o, i) => (o.ok ? [] : [`${authors[i]}: ${o.error.message}`]));
    return { marked: marked.length, errors };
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
    let unregisterError: string | undefined;
    try {
      await runCommand(this.target, ["unregister"]);
    } catch (err) {
      unregisterError = (err as Error).message;
    }
    await runCommand(this.target, ["deleteLocalAccountData", "--ignore-registered"]);
    this.store.close();
    for (const suffix of ["", "-wal", "-shm"]) rmSync(this.dbPath + suffix, { force: true });
    rmSync(this.configPath, { force: true });
    return { unregisterError };
  }
}
