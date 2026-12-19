import * as fs from "fs";
import * as path from "path";

import { decodeJwtPayload } from "../agents/jwt.ts";

export { normalizeBearerToken as normalizeCodexAuthorizationHeader } from "../agents/http.ts";

/**
 * Codex sign-ins in a CODEX_HOME: the active `auth.json` plus any saved `accounts/*.auth.json`.
 * Read-only: the Codex CLI owns these files and renews its own tokens.
 */

const ACTIVE_AUTH_FILE = "auth.json";
const SAVED_ACCOUNTS_DIR = "accounts";
const SAVED_SUFFIX = ".auth.json";
const OPENAI_AUTH_CLAIM = "https://api.openai.com/auth";

export type CodexOAuthAccount = {
  id: string;
  label: string;
  token: string;
  accountId: string | null;
  userId: string | null;
  source: "active" | "stored";
  /** Where the token came from; read again (never written) when the token has expired. */
  authFilePath: string;
};

/** What one auth file says, with every field optional. */
type AuthFileContents = { token: string | null; accountId: string | null; userId: string | null; name: string | null };

const NOTHING: AuthFileContents = { token: null, accountId: null, userId: null, name: null };

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null;
}

/** The first argument that is a non-blank string, trimmed; otherwise null. */
function text(...values: unknown[]): string | null {
  const found = values.map((value) => (typeof value === "string" ? value.trim() : "")).find(Boolean);
  return found ?? null;
}

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

/**
 * The Codex home: `CODEX_HOME` when set (and only if it exists — no silent fallback), otherwise
 * `.codex` under the native user home. Git Bash can set HOME separately from USERPROFILE.
 */
export function resolveCodexHome(vars: NodeJS.ProcessEnv = process.env, platform = process.platform): string | null {
  const override = text(vars.CODEX_HOME);
  const home = platform === "win32" ? text(vars.USERPROFILE, vars.HOME) : text(vars.HOME, vars.USERPROFILE);
  const candidate = override ?? (home ? path.join(home, ".codex") : null);
  return candidate && isDirectory(candidate) ? candidate : null;
}

function readAuthFile(file: string): AuthFileContents {
  let tokens: JsonObject | null;
  try {
    tokens = asObject(asObject(JSON.parse(fs.readFileSync(file, "utf-8")))?.tokens);
  } catch {
    return NOTHING;
  }
  if (!tokens) return NOTHING;

  // The id token says who signed in; its signature doesn't matter for a label.
  const claims = typeof tokens.id_token === "string" ? decodeJwtPayload<JsonObject>(tokens.id_token) : null;
  const openai = asObject(claims?.[OPENAI_AUTH_CLAIM]);
  return {
    token: text(tokens.access_token),
    accountId: text(tokens.account_id, tokens.accountId),
    userId: text(openai?.user_id, openai?.chatgpt_user_id),
    name: text(claims?.name, claims?.email),
  };
}

/** Only retry a CLI renewal when the file still identifies the same user and workspace. */
export function readRenewedCodexAccount(account: {
  authFilePath?: string;
  userId?: string | null;
  accountId: string | null;
}): Pick<CodexOAuthAccount, "token" | "accountId" | "userId"> | null {
  if (!account.authFilePath || !account.userId) return null;
  const next = readAuthFile(account.authFilePath);
  if (!next.token || next.userId !== account.userId || next.accountId !== account.accountId) return null;
  return { token: next.token, userId: next.userId, accountId: next.accountId };
}

/** Saved accounts may be named base64url("<user id>::<account id>").auth.json. */
function idsFromSavedName(stem: string): { userId: string; accountId: string } | null {
  const decoded = Buffer.from(stem, "base64url").toString("utf-8");
  const split = decoded.indexOf("::");
  if (split < 0) return null;
  const userId = text(decoded.slice(0, split));
  const accountId = text(decoded.slice(split + 2));
  return userId && accountId ? { userId, accountId } : null;
}

/** Without a name in the id token: the user id, else the file name made readable, else the account id. */
function savedAccountLabel(stem: string, accountId: string, userId: string | null): string {
  return userId ?? (stem.replace(/[-_]+/g, " ").trim() || accountId);
}

/**
 * Keys that identify one sign-in: the user and workspace pair when both are known, and the token.
 * Two entries sharing any key are the same sign-in.
 */
export function getCodexAccountDedupeKeys(
  account: Pick<CodexOAuthAccount, "token" | "userId" | "accountId">,
): string[] {
  const { token, userId, accountId } = account;
  const tokenKey = `token:${token}`;
  return userId && accountId ? [`user-account:${userId}:${accountId}`, tokenKey] : [tokenKey];
}

function savedAccountFiles(dir: string): string[] {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const names = entries.filter((entry) => entry.isFile() && entry.name.endsWith(SAVED_SUFFIX)).map((e) => e.name);
    return names.sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function activeAccount(home: string): CodexOAuthAccount | null {
  const file = path.join(home, ACTIVE_AUTH_FILE);
  const auth = readAuthFile(file);
  if (!auth.token) return null;
  return {
    id: "codex-active",
    label: auth.name ?? "Active",
    token: auth.token,
    accountId: auth.accountId,
    userId: auth.userId,
    source: "active",
    authFilePath: file,
  };
}

/** A saved account needs a workspace id, from the file or its name; without one it's ambiguous. */
function savedAccount(dir: string, fileName: string): CodexOAuthAccount | null {
  const file = path.join(dir, fileName);
  const stem = fileName.slice(0, -SAVED_SUFFIX.length);
  const auth = readAuthFile(file);
  const fromName = idsFromSavedName(stem);
  const accountId = auth.accountId ?? fromName?.accountId ?? null;
  const userId = auth.userId ?? fromName?.userId ?? null;
  if (!auth.token || !accountId) return null;
  return {
    id: `codex-${stem}`,
    label: auth.name ?? savedAccountLabel(stem, accountId, userId),
    token: auth.token,
    accountId,
    userId,
    source: "stored",
    authFilePath: file,
  };
}

/** Every distinct sign-in in a Codex home, the active one first. */
export function listCodexOAuthAccounts(
  options: { codexHome?: string; env?: NodeJS.ProcessEnv } = {},
): CodexOAuthAccount[] {
  const home = options.codexHome ?? resolveCodexHome(options.env);
  if (!home) return [];

  const savedDir = path.join(home, SAVED_ACCOUNTS_DIR);
  const found = [activeAccount(home), ...savedAccountFiles(savedDir).map((name) => savedAccount(savedDir, name))];
  const claimed = new Set<string>();
  return found.filter((account): account is CodexOAuthAccount => {
    if (!account) return false;
    const keys = getCodexAccountDedupeKeys(account);
    if (keys.some((key) => claimed.has(key))) return false;
    keys.forEach((key) => claimed.add(key));
    return true;
  });
}
