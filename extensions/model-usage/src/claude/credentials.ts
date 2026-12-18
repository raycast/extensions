import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import type { ClaudeAccountIdentity, ClaudeError } from "./types.ts";

/**
 * Finding Claude Code sign-ins. Everything here only reads: Claude Code owns its Keychain items and
 * files, and no refresh token is ever kept, so nothing can renew or rotate its sign-in by mistake.
 */

const STOCK_DIR_NAME = ".claude";
const CREDENTIALS_FILE = ".credentials.json";
const ACCOUNT_CONFIG_FILE = ".claude.json";
const BASE_KEYCHAIN_SERVICE = "Claude Code-credentials";
const PROFILE_SCOPE = "user:profile";

/** Shown under a sign-in error on the card, like the not-connected card's hint. */
export const CLAUDE_SIGN_IN_HINT = "After signing in, press ⌘R to check again.";

export const CLAUDE_MISSING_SCOPE: ClaudeError = {
  type: "missing_scope",
  message: "Claude Code's sign-in can't read usage. Run `claude auth login` to sign in again.",
  hint: CLAUDE_SIGN_IN_HINT,
};

/** What the usage request needs from a sign-in. The refresh token is deliberately not part of it. */
export type ClaudeCredentials = {
  accessToken: string;
  /** Epoch ms. */
  expiresAt?: number;
  scopes: string[];
  rateLimitTier?: string;
  subscriptionType?: string;
  source: "file" | "keychain";
};

/** One sign-in found on disk or in the Keychain, ready for the accounts hook. */
export type ClaudeOAuthAccount = {
  id: string;
  label: string;
  token: string;
  /** With symlinks resolved, so two spellings of one home are recognised as one account. */
  configDir: string;
  credentials: ClaudeCredentials;
  /** Set when the token can't read usage; the row still shows, with this error. */
  scopeError: ClaudeError | null;
  identity: ClaudeAccountIdentity | null;
};

export type KeychainReader = (service: string) => string | null | Promise<string | null>;

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
}

/** The first argument that is a non-blank string, trimmed. */
function firstText(...values: unknown[]): string | undefined {
  const texts = values.map((value) => (typeof value === "string" ? value.trim() : ""));
  return texts.find(Boolean);
}

/** JSON, or JSON stored as hex bytes (some Keychain writers do that), or null. */
function decodeSecret(raw: string): JsonObject | null {
  const hex = raw.trim().replace(/^0x/i, "");
  const looksHex = hex.length > 0 && hex.length % 2 === 0 && /^[\da-f]+$/i.test(hex);
  return jsonObject(raw) ?? (looksHex ? jsonObject(Buffer.from(hex, "hex").toString("utf8")) : null);
}

function jsonObject(text: string): JsonObject | null {
  try {
    return asObject(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The `claudeAiOauth` block of a stored secret as credentials, or null when it has no access token. */
function toCredentials(secret: JsonObject | null, source: ClaudeCredentials["source"]): ClaudeCredentials | null {
  const oauth = asObject(secret?.claudeAiOauth);
  const rawToken = typeof oauth?.accessToken === "string" ? oauth.accessToken.trim() : "";
  const accessToken = rawToken.replace(/^bearer\s+/i, "").trim();
  if (!oauth || !accessToken) return null;

  return {
    accessToken,
    expiresAt: typeof oauth.expiresAt === "number" ? oauth.expiresAt : undefined,
    scopes: Array.isArray(oauth.scopes) ? (oauth.scopes as string[]) : [],
    rateLimitTier: firstText(oauth.rateLimitTier, oauth.rate_limit_tier),
    subscriptionType: firstText(oauth.subscriptionType, oauth.subscription_type),
    source,
  };
}

/** A sign-in without `user:profile` still names a real account, so the error is reported on its row. */
export function validateClaudeScopes(signIn: ClaudeCredentials): ClaudeError | null {
  return signIn.scopes.includes(PROFILE_SCOPE) ? null : CLAUDE_MISSING_SCOPE;
}

/**
 * `.credentials.json` paths to try: `CLAUDE_CONFIG_DIR` first when it is set, then the stock
 * `~/.claude`, each listed once.
 */
export function resolveClaudeCredentialsPaths(vars: NodeJS.ProcessEnv = process.env): string[] {
  const dirs = [vars.CLAUDE_CONFIG_DIR?.trim(), path.join(os.homedir(), STOCK_DIR_NAME)];
  const files = dirs.filter((dir): dir is string => Boolean(dir)).map((dir) => path.resolve(dir, CREDENTIALS_FILE));
  return Array.from(new Set(files));
}

/**
 * The signed-in account, from Claude Code's own `.claude.json` (credentials carry the plan, not who
 * it belongs to). Only `oauthAccount` is used; the accounts hook caches the result.
 */
export function readClaudeAccountIdentity(dir: string): ClaudeAccountIdentity | null {
  let config: JsonObject | null;
  try {
    config = asObject(JSON.parse(fs.readFileSync(path.resolve(dir, ACCOUNT_CONFIG_FILE), "utf-8")));
  } catch {
    return null;
  }
  const signedIn = asObject(config?.oauthAccount);
  if (!signedIn) return null;

  const accountUuid = firstText(signedIn.accountUuid);
  const organizationUuid = firstText(signedIn.organizationUuid);
  const identity: ClaudeAccountIdentity = {
    ...(accountUuid ? { accountUuid } : {}),
    ...(organizationUuid ? { organizationUuid } : {}),
    email: firstText(signedIn.emailAddress) ?? null,
    displayName: firstText(signedIn.displayName) ?? null,
    organizationName: firstText(signedIn.organizationName) ?? null,
  };
  const knowsWho = accountUuid || identity.email || identity.displayName || identity.organizationName;
  return knowsWho ? identity : null;
}

/**
 * A row label. A named home (`~/.claude-work` → "work") says what the user meant, so it wins; the
 * stock `~/.claude` says nothing, so it borrows the account's name, then "Default".
 */
export function deriveClaudeAccountLabel(dir: string, identity?: ClaudeAccountIdentity | null): string {
  const dirName = path.basename(path.resolve(dir)).replace(/^\./, "");
  if (dirName && dirName.toLowerCase() !== "claude") {
    return dirName.replace(/^claude[-_.]?/i, "") || dirName;
  }
  const emailUser = identity?.email ? identity.email.split("@")[0] : undefined;
  return (identity?.displayName ?? emailUser) || "Default";
}

function withHome(target: string, homeDir: string): string {
  const underHome = target === "~" || target.startsWith("~/");
  return underHome ? path.resolve(homeDir, target.slice(2)) : path.resolve(target);
}

/**
 * The Keychain service that holds a config dir's sign-in. Claude Code uses the bare name for the
 * stock `~/.claude` and appends the first 8 hex digits of SHA-256(absolute dir) for any other home.
 * The scheme is undocumented, so a miss just falls back to the credentials file.
 */
export function claudeKeychainService(dir: string, home: string = os.homedir()): string {
  const absolute = withHome(dir, home);
  if (absolute === path.resolve(home, STOCK_DIR_NAME)) return BASE_KEYCHAIN_SERVICE;
  const suffix = createHash("sha256").update(absolute).digest("hex").slice(0, 8);
  return `${BASE_KEYCHAIN_SERVICE}-${suffix}`;
}

const run = promisify(execFile);
async function readMacKeychain(service: string): Promise<string | null> {
  if (process.platform !== "darwin") return null;
  try {
    const { stdout: secret } = await run("security", ["find-generic-password", "-s", service, "-w"], {
      encoding: "utf-8",
      timeout: 5000,
    });
    return secret.trim() || null;
  } catch {
    return null;
  }
}

function readCredentialsFile(file: string): ClaudeCredentials | null {
  try {
    return toCredentials(decodeSecret(fs.readFileSync(file, "utf-8")), "file");
  } catch {
    return null;
  }
}

/** Symlinks resolved where the directory exists; otherwise the plain absolute path. */
function canonicalDir(configDir: string): string {
  const absolute = path.resolve(configDir);
  try {
    return fs.realpathSync(absolute);
  } catch {
    return absolute;
  }
}

/**
 * The sign-in of one config dir. On macOS the Keychain comes first: Claude Code writes there, and a
 * `.credentials.json` beside it can be days stale.
 */
async function readConfigDir(
  dir: string,
  readKeychain: KeychainReader,
  home: string,
): Promise<ClaudeOAuthAccount | null> {
  const service = claudeKeychainService(dir, home);
  const stored = await readKeychain(service);
  const fromKeychain = stored ? toCredentials(decodeSecret(stored), "keychain") : null;
  const file = path.resolve(dir, CREDENTIALS_FILE);
  const signIn = fromKeychain ?? readCredentialsFile(file);
  if (signIn === null) return null;

  const who = readClaudeAccountIdentity(dir);
  return {
    id: fromKeychain ? `keychain:${service}` : file,
    label: deriveClaudeAccountLabel(dir, who),
    token: signIn.accessToken,
    configDir: canonicalDir(dir),
    credentials: signIn,
    scopeError: validateClaudeScopes(signIn),
    identity: who,
  };
}

/**
 * Drops repeats of one login. The token alone isn't enough: `~/.claude` symlinked to a profile has
 * two Keychain items with different tokens, so the same resolved config dir also counts as a repeat.
 */
export function dedupeClaudeAccounts(found: ClaudeOAuthAccount[]): ClaudeOAuthAccount[] {
  const claimed = new Set<string>();
  const keep: ClaudeOAuthAccount[] = [];
  for (const candidate of found) {
    const keys = [`token\n${candidate.token}`];
    if (candidate.configDir) keys.push(`dir\n${candidate.configDir}`);
    if (keys.some((key) => claimed.has(key))) continue;
    keys.forEach((key) => claimed.add(key));
    keep.push(candidate);
  }
  return keep;
}

export interface ListClaudeAccountsOptions {
  /** Read only this config dir. */
  configDir?: string;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  readKeychain?: KeychainReader;
}

const isAccount = (value: ClaudeOAuthAccount | null): value is ClaudeOAuthAccount => value !== null;

/**
 * Every Claude sign-in: one config dir when asked, otherwise `CLAUDE_CONFIG_DIR` and the stock
 * `~/.claude` together, so a personal and a work login show side by side.
 */
export async function listClaudeOAuthAccounts(options: ListClaudeAccountsOptions = {}): Promise<ClaudeOAuthAccount[]> {
  const homeDir = options.homeDir ?? os.homedir();
  const readKeychain = options.readKeychain ?? readMacKeychain;
  const dirs = options.configDir
    ? [options.configDir]
    : resolveClaudeCredentialsPaths(options.env ?? process.env).map((file) => path.dirname(file));
  const accounts = await Promise.all(dirs.map((dir) => readConfigDir(dir, readKeychain, homeDir)));
  return dedupeClaudeAccounts(accounts.filter(isAccount));
}
