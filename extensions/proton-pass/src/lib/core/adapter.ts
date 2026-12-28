import {
  normalizeAttachments,
  normalizeFolder,
  normalizeItem,
  normalizeItemDetail,
  normalizeShareRoles,
  normalizeVault,
  totpUriOf,
} from "../pass-cli-normalize";
import { Folder, Item, ItemDetail, PassCliError, PasswordOptions, Vault, VaultRole } from "../types";
import { CommandDescriptor, ExecCliOptions, execCli, normalizeCliExecutionError } from "./exec";
import { changeLockCode, changeLockDelay, createLock, LockChange, removeSessionLock } from "./session-lock";
import { canCheckLockState, checkLockState, unlockSession, UnlockOutcome } from "./unlock";

export function passwordArgs(options: PasswordOptions): string[] {
  if (options.type === "random") {
    const args = ["password", "generate", "random"];
    if (options.length !== undefined) args.push("--length", String(options.length));
    if (options.includeNumbers !== undefined) args.push("--numbers", String(options.includeNumbers));
    if (options.includeUppercase !== undefined) args.push("--uppercase", String(options.includeUppercase));
    if (options.includeSymbols !== undefined) args.push("--symbols", String(options.includeSymbols));
    return args;
  }

  const args = ["password", "generate", "passphrase"];
  if (options.words !== undefined) args.push("--count", String(options.words));
  if (options.separator !== undefined) args.push("--separator", options.separator);
  if (options.capitalize !== undefined) args.push("--capitalise", String(options.capitalize));
  if (options.includeNumbers !== undefined) args.push("--numbers", String(options.includeNumbers));
  return args;
}

/** A forced logout only removes the local session, for when ending it on Proton's servers fails. */
export function logoutArgs(force: boolean): string[] {
  return force ? ["logout", "--force"] : ["logout"];
}

export function authCheckArgs(): string[] {
  return ["info"];
}

/** `info`, which says whether the session has a lock code: see checkSession. */
export function sessionInfoArgs(): string[] {
  return ["info", "--output", "json"];
}

/** What the session check found: whether pass-cli has a session, whether it's locked, and whether it has a lock code. */
export interface SessionCheck {
  state: "open" | "locked" | "ended";
  hasLock: boolean;
}

/** The session's lock, if it has one. */
export interface SessionLock {
  hasLock: boolean;
  lockAfterSeconds?: number;
}

/** `session_has_lock`, in pass-cli's info since 2.2.2. */
function hasLockCode(info: string): boolean {
  try {
    const data: unknown = JSON.parse(info);
    return isRecord(data) && data.session_has_lock === true;
  } catch {
    return false;
  }
}

/** `session_lock_after_seconds`: how long the session may stay unused before Proton locks it, 30 to 900 seconds. */
function lockAfterSeconds(info: string): number | undefined {
  try {
    const data: unknown = JSON.parse(info);
    const seconds = isRecord(data) ? data.session_lock_after_seconds : undefined;
    return typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
  } catch {
    return undefined;
  }
}

export function vaultListArgs(): string[] {
  return ["vault", "list", "--output", "json"];
}

export function vaultShareListArgs(): string[] {
  return ["share", "list", "--only-vaults", "true", "--output", "json"];
}

export function itemShareListArgs(): string[] {
  return ["share", "list", "--only-items", "true", "--output", "json"];
}

export function vaultMemberListArgs(shareId: string): string[] {
  return ["vault", "member", "list", `--share-id=${shareId}`, "--output", "json"];
}

// IDs are passed as `--flag=value`: they are base64url and can start with "-", which pass-cli would
// otherwise parse as another option ("unexpected argument '-5' found").
export function itemListArgs(shareId: string): string[] {
  return ["item", "list", `--share-id=${shareId}`, "--output", "json", "--show-secrets"];
}

/** A vault's items without their contents: their name, type and folder. */
export function itemSummaryListArgs(shareId: string): string[] {
  return ["item", "list", `--share-id=${shareId}`, "--output", "json"];
}

export function folderListArgs(shareId: string): string[] {
  return ["folder", "list", `--share-id=${shareId}`, "--output", "json"];
}

export function itemViewArgs(shareId: string, itemId: string): string[] {
  return ["item", "view", `--share-id=${shareId}`, `--item-id=${itemId}`, "--output", "json"];
}

/** Like the IDs, the file's path stays attached to its flag. */
export function attachmentDownloadArgs(
  shareId: string,
  itemId: string,
  attachmentId: string,
  outputPath: string,
): string[] {
  return [
    "item",
    "attachment",
    "download",
    `--share-id=${shareId}`,
    `--item-id=${itemId}`,
    `--attachment-id=${attachmentId}`,
    `--output=${outputPath}`,
  ];
}

/** How long a download may take: the other commands get a minute, which a large file on a slow connection outlasts. */
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

export function itemTotpArgs(shareId: string, itemId: string): string[] {
  return ["item", "totp", `--share-id=${shareId}`, `--item-id=${itemId}`, "--output", "json"];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseJson(text: string, context: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new PassCliError(
      `Unexpected ${context} output from pass-cli. Please update pass-cli and try again.`,
      "invalid_output",
    );
  }
}

function unwrapItemResponse(data: unknown): unknown {
  if (!isRecord(data)) return data;
  const wrapperKeys = ["item", "data", "result", "response", "payload"];
  for (const key of wrapperKeys) {
    if (!isRecord(data[key])) continue;
    const inner = data[key] as Record<string, unknown>;
    for (const innerKey of wrapperKeys) {
      if (isRecord(inner[innerKey])) return inner[innerKey];
    }
    return inner;
  }
  return data;
}

function trimOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseShares(text: string): unknown[] {
  const data = parseJson(text, "share list");
  const rawShares = Array.isArray(data) ? data : isRecord(data) ? data.shares : undefined;
  if (!Array.isArray(rawShares)) {
    throw new PassCliError("Unexpected share list output from pass-cli.", "invalid_output");
  }
  return rawShares;
}

/** What `item list` prints besides the items, each handed over apart. */
export interface ItemListListeners {
  /** Gets the otpauth URI of each login that has one, which `Item` never holds. */
  onTotpUri?: (itemId: string, uri: string) => void;
  /**
   * Gets the vault's folders, empty ones included, which pass-cli prints with its items from 2.6.0. Not called when it
   * doesn't, e.g. with pass-cli 2.5.1, or when it couldn't list them.
   */
  onFolders?: (folders: Folder[]) => void;
}

/**
 * The folders `item list` printed, if any. One it can't read leaves them all to `folder list`, as a failure to list
 * them does, rather than failing the items.
 */
function foldersListedWithItems(rawFolders: unknown): Folder[] | undefined {
  if (!Array.isArray(rawFolders)) return undefined;
  try {
    return rawFolders.map(normalizeFolder);
  } catch {
    return undefined;
  }
}

export interface PassCliAdapter {
  generatePassword(options: PasswordOptions): Promise<string>;
  checkAuth(): Promise<boolean>;
  /**
   * Whether the session is open, locked or ended. For a session with a lock code, `onLockCode` is called as soon as
   * that's known, before pass-cli is asked whether it's locked, with how long it may stay unused before Proton locks it.
   */
  checkSession(onLockCode?: (lockAfterSeconds?: number) => void): Promise<SessionCheck>;
  logout(force: boolean): Promise<void>;
  /** Whether the session has a lock, locked or not, and how long it may stay unused before Proton locks it. */
  sessionLock(): Promise<SessionLock>;
  /** Changes the lock's delay: see changeLockDelay. */
  changeLockDelay(code: string, seconds: number): Promise<LockChange>;
  /** Changes the lock's code, keeping its delay: see changeLockCode. */
  changeLockCode(code: string, newCode: string, seconds: number): Promise<LockChange>;
  /** Creates the session's lock: see createLock. */
  createLock(code: string, seconds: number): Promise<void>;
  /** Removes the session's lock: see removeSessionLock. */
  removeLock(code: string): Promise<void>;
  /** Unlocks a locked session with its lock code: see unlockSession. */
  unlock(code: string): Promise<UnlockOutcome>;
  listVaults(): Promise<Vault[]>;
  /** The user's role on each vault, by share ID. */
  listVaultRoles(): Promise<Map<string, VaultRole>>;
  /** Share IDs of the items shared with the user on their own, outside their vaults. */
  listItemShares(): Promise<string[]>;
  /** Number of people with access to a vault, the user included. */
  countVaultMembers(shareId: string): Promise<number>;
  listItems(shareId: string, vaultName: string, listeners?: ItemListListeners): Promise<Item[]>;
  /** The folders of a vault, nested ones included. */
  listFolders(shareId: string): Promise<Folder[]>;
  getItem(shareId: string, itemId: string, vaultName?: string): Promise<ItemDetail>;
  getTotpCodes(shareId: string, itemId: string): Promise<Record<string, string>>;
  /**
   * Saves an attachment, decrypted, in the file at `outputPath`. pass-cli creates that file, or empties the one that's
   * there, before it downloads: a download that fails leaves it behind.
   */
  downloadAttachment(shareId: string, itemId: string, attachmentId: string, outputPath: string): Promise<void>;
}

/**
 * The vaults whose contents a policy hides, once pass-cli has refused them: they're listed without
 * their contents straight away from then on, rather than refused again first.
 */
const policyHiddenShares = new Set<string>();

export interface PassCliAdapterHooks {
  /**
   * Called when pass-cli answered a command on the account, which Proton counts as using the session: its lock's delay
   * starts again. Not for `info`, `password` or the lock check, which may not.
   */
  onSessionUsed?: () => void;
}

/** The commands that use the account on Proton's servers, refused while the session is locked. */
const ACCOUNT_COMMANDS = new Set(["vault", "share", "item", "folder"]);

export function createPassCliAdapter(
  command: CommandDescriptor,
  execOptions: ExecCliOptions = {},
  hooks: PassCliAdapterHooks = {},
): PassCliAdapter {
  async function run(args: readonly string[], timeout?: number): Promise<string> {
    try {
      const { stdout } = await execCli(command, args, timeout ? { ...execOptions, timeout } : execOptions);
      if (ACCOUNT_COMMANDS.has(args[0])) hooks.onSessionUsed?.();
      return stdout.trim();
    } catch (error) {
      throw normalizeCliExecutionError(error, command.file);
    }
  }

  /**
   * A vault's items with their contents. pass-cli 2.7.1 refuses them for a vault shared with a flag that hides them
   * ("not allowed by policy"), but still lists the items' names, types and folders, which show then.
   */
  async function listItemsOutput(shareId: string): Promise<string> {
    if (policyHiddenShares.has(shareId)) return run(itemSummaryListArgs(shareId));
    try {
      return await run(itemListArgs(shareId));
    } catch (error) {
      if (!(error instanceof PassCliError && error.type === "hidden_by_policy")) throw error;
      policyHiddenShares.add(shareId);
      return run(itemSummaryListArgs(shareId));
    }
  }

  return {
    generatePassword: async (options) => run(passwordArgs(options)),
    logout: async (force) => {
      await run(logoutArgs(force));
    },
    sessionLock: async () => {
      const info = await run(sessionInfoArgs());
      return hasLockCode(info) ? { hasLock: true, lockAfterSeconds: lockAfterSeconds(info) } : { hasLock: false };
    },
    changeLockDelay: (code, seconds) => changeLockDelay(command, code, seconds, { env: execOptions.env }),
    changeLockCode: (code, newCode, seconds) =>
      changeLockCode(command, code, newCode, seconds, { env: execOptions.env }),
    createLock: (code, seconds) => createLock(command, code, seconds, { env: execOptions.env }),
    removeLock: (code) => removeSessionLock(command, code, { env: execOptions.env }),
    unlock: (code) => unlockSession(command, code, { env: execOptions.env }),
    checkAuth: async () => {
      try {
        await run(authCheckArgs());
        return true;
      } catch (error) {
        if (error instanceof PassCliError && error.type === "not_authenticated") return false;
        throw error;
      }
    },
    checkSession: async (onLockCode) => {
      const ended: SessionCheck = { state: "ended", hasLock: false };
      let info: string;
      try {
        info = await run(sessionInfoArgs());
      } catch (error) {
        if (error instanceof PassCliError && error.type === "not_authenticated") return ended;
        throw error;
      }
      if (!hasLockCode(info)) return { state: "open", hasLock: false };
      onLockCode?.(lockAfterSeconds(info));
      // Where it can't be asked, a locked session shows once a listing is refused.
      if (!canCheckLockState()) return { state: "open", hasLock: true };
      try {
        const lock = await checkLockState(command, { env: execOptions.env });
        return { state: lock === "locked" ? "locked" : "open", hasLock: lock !== "none" };
      } catch (error) {
        if (error instanceof PassCliError && error.type === "not_authenticated") return ended;
        throw error;
      }
    },
    listVaults: async () => {
      const data = parseJson(await run(vaultListArgs()), "vault list");
      const rawVaults = Array.isArray(data) ? data : isRecord(data) ? data.vaults : undefined;
      if (!Array.isArray(rawVaults)) {
        throw new PassCliError("Unexpected vault list output from pass-cli.", "invalid_output");
      }
      return rawVaults.map(normalizeVault);
    },
    listVaultRoles: async () => normalizeShareRoles(parseShares(await run(vaultShareListArgs()))),
    listItemShares: async () =>
      parseShares(await run(itemShareListArgs())).flatMap((raw) => {
        const shareId = isRecord(raw) ? trimOrUndefined(raw.id ?? raw.share_id) : undefined;
        return shareId ? [shareId] : [];
      }),
    countVaultMembers: async (shareId) => {
      const data = parseJson(await run(vaultMemberListArgs(shareId)), "vault member list");
      const members = Array.isArray(data) ? data : isRecord(data) ? data.members : undefined;
      if (!Array.isArray(members)) {
        throw new PassCliError("Unexpected vault member list output from pass-cli.", "invalid_output");
      }
      return members.length;
    },
    listItems: async (shareId, vaultName, listeners = {}) => {
      const data = parseJson(await listItemsOutput(shareId), "item list");
      const rawItems = Array.isArray(data) ? data : isRecord(data) ? data.items : undefined;
      if (!Array.isArray(rawItems)) {
        throw new PassCliError("Unexpected item list output from pass-cli.", "invalid_output");
      }
      const folders = isRecord(data) ? foldersListedWithItems(data.folders) : undefined;
      if (folders) listeners.onFolders?.(folders);
      return rawItems
        .filter(
          (item): item is Record<string, unknown> =>
            isRecord(item) && trimOrUndefined(item.state)?.toLowerCase() !== "trashed",
        )
        .map((raw) => {
          const item = normalizeItem(raw, vaultName, shareId);
          const totpUri = totpUriOf(raw);
          if (totpUri) listeners.onTotpUri?.(item.itemId, totpUri);
          return item;
        });
    },
    listFolders: async (shareId) => {
      const data = parseJson(await run(folderListArgs(shareId)), "folder list");
      const rawFolders = Array.isArray(data) ? data : isRecord(data) ? data.folders : undefined;
      if (!Array.isArray(rawFolders)) {
        throw new PassCliError("Unexpected folder list output from pass-cli.", "invalid_output");
      }
      return rawFolders.map(normalizeFolder);
    },
    getItem: async (shareId, itemId, vaultName) => {
      const data = parseJson(await run(itemViewArgs(shareId, itemId)), "item view");
      return {
        ...normalizeItemDetail(unwrapItemResponse(data), vaultName, shareId),
        // Printed beside the item, not in it.
        attachments: normalizeAttachments(isRecord(data) ? data.attachments : undefined),
      };
    },
    downloadAttachment: async (shareId, itemId, attachmentId, outputPath) => {
      await run(attachmentDownloadArgs(shareId, itemId, attachmentId, outputPath), DOWNLOAD_TIMEOUT_MS);
    },
    getTotpCodes: async (shareId, itemId) => {
      const data = parseJson(await run(itemTotpArgs(shareId, itemId)), "item totp");
      const raw = isRecord(data) && isRecord(data.totps) ? data.totps : data;
      if (!isRecord(raw)) {
        throw new PassCliError("Unexpected TOTP output from pass-cli.", "invalid_output");
      }
      return Object.fromEntries(
        Object.entries(raw)
          .map(([key, value]) => [key, trimOrUndefined(value)] as const)
          .filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
      );
    },
  };
}
