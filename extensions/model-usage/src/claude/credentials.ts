import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import type { ClaudeAccountIdentity, ClaudeError } from "./types.ts";

const STOCK_DIR_NAME = ".claude";
const CREDENTIALS_FILE = ".credentials.json";
const ACCOUNT_CONFIG_FILE = ".claude.json";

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
  /** `cli`: Claude Code keeps the token to itself and reports usage on our behalf (see cli.ts). */
  source: "file" | "cli";
};

/** One sign-in from a file or the CLI, ready for the accounts hook. */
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

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
}

/** The first argument that is a non-blank string, trimmed. */
function firstText(...values: unknown[]): string | undefined {
  const texts = values.map((value) => (typeof value === "string" ? value.trim() : ""));
  return texts.find(Boolean);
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

function readCredentialsFile(file: string): ClaudeCredentials | null {
  try {
    return toCredentials(jsonObject(fs.readFileSync(file, "utf-8")), "file");
  } catch {
    return null;
  }
}

/** Whether this is `~/.claude`, the home Claude Code uses when CLAUDE_CONFIG_DIR isn't set. */
export function isStockClaudeDir(dir: string): boolean {
  return canonicalDir(dir) === canonicalDir(path.join(os.homedir(), STOCK_DIR_NAME));
}

/** Symlinks resolved where the directory exists; otherwise the plain absolute path. */
export function canonicalDir(configDir: string): string {
  const absolute = path.resolve(configDir);
  try {
    return fs.realpathSync(absolute);
  } catch {
    return absolute;
  }
}

function readConfigDir(dir: string): ClaudeOAuthAccount | null {
  const file = path.resolve(dir, CREDENTIALS_FILE);
  const signIn = readCredentialsFile(file);
  if (signIn === null) return null;

  const who = readClaudeAccountIdentity(dir);
  return {
    id: file,
    label: deriveClaudeAccountLabel(dir, who),
    token: signIn.accessToken,
    configDir: canonicalDir(dir),
    credentials: signIn,
    scopeError: validateClaudeScopes(signIn),
    identity: who,
  };
}

/** Treat a symlinked configuration directory as one account. */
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
  /** Asks the CLI about a home with no usable credentials file. Left out, only files are read. */
  readCliAccount?: (configDir: string) => Promise<ClaudeOAuthAccount | null>;
}

const isAccount = (value: ClaudeOAuthAccount | null): value is ClaudeOAuthAccount => value !== null;

/**
 * Every Claude sign-in: one config dir when asked, otherwise `CLAUDE_CONFIG_DIR` and the stock
 * `~/.claude` together, so a personal and a work login show side by side.
 */
export async function listClaudeOAuthAccounts(options: ListClaudeAccountsOptions = {}): Promise<ClaudeOAuthAccount[]> {
  const dirs = options.configDir
    ? [options.configDir]
    : resolveClaudeCredentialsPaths(options.env ?? process.env).map((file) => path.dirname(file));
  const accounts = await Promise.all(
    dirs.map(async (dir) => {
      const fromFile = readConfigDir(dir);
      const expiresAt = fromFile?.credentials.expiresAt;
      const usable = fromFile && !fromFile.scopeError && (expiresAt === undefined || expiresAt > Date.now());
      if (usable || !options.readCliAccount) return fromFile;
      // Where the CLI uses the Keychain, a credentials file beside it can be a stale leftover.
      return (await options.readCliAccount(dir).catch(() => null)) ?? fromFile;
    }),
  );
  return dedupeClaudeAccounts(accounts.filter(isAccount));
}
