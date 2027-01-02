import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { decodeJwtPayload } from "../agents/jwt.ts";

/*
 * Cursor keeps its sign-in in a VS Code state database (and, on Windows, also in `auth.json`). Both are
 * only ever read: Cursor renews its own token, so an expired one is reported, never refreshed here.
 */

const STATE_DB_TOKEN_KEY = "cursorAuth/accessToken";
const STATE_DB_QUERY = `SELECT value FROM ItemTable WHERE key = '${STATE_DB_TOKEN_KEY}' LIMIT 1;`;

/** A token this close to expiry is treated as expired: it could lapse mid-request. */
const EXPIRY_MARGIN_MS = 60_000;
const USER_ID_PATTERN = /^[A-Za-z0-9._-]+$/;
const SESSION_COOKIE_PATTERN = /(?:^|;\s*)WorkosCursorSessionToken=([^;]+)/;

/** What a token gives: the cookie cursor.com expects, whose account it is, and whether it has lapsed. */
interface TokenSession {
  readonly userId: string;
  readonly cookieHeader: string;
  /** Cursor renews its own token; an expired one is reported as a sign-in to renew, never refreshed here. */
  readonly expired: boolean;
}

export type CursorAppAuthSession = TokenSession & { readonly source: "cursor-app" };

/** Where Cursor's sign-in lives on this machine. */
interface CursorFiles {
  dbPath: string;
  authFilePath: string;
  platform: NodeJS.Platform;
}

export type CursorQuery = (dbPath: string, query: string) => Promise<{ value?: unknown }[]>;

function nonBlank(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/** The account id at the end of a `provider|id` subject, when it is a plain identifier. */
function userIdFromSubject(subject: unknown): string | null {
  if (typeof subject !== "string") return null;
  const candidate = nonBlank(subject.split("|").findLast((segment) => segment !== ""));
  return candidate !== null && USER_ID_PATTERN.test(candidate) ? candidate : null;
}

function readClaims(token: string): { sub?: unknown; exp?: unknown } | null {
  return decodeJwtPayload<{ sub?: unknown; exp?: unknown }>(token);
}

function sessionFromToken(token: string, now: number): TokenSession | null {
  const claims = readClaims(token);
  const userId = userIdFromSubject(claims?.sub);
  if (typeof claims?.exp !== "number" || userId === null) return null;
  const expiresAt = claims.exp * 1000;
  const cookieHeader = `WorkosCursorSessionToken=${userId}%3A%3A${token}`;
  return { userId, cookieHeader, expired: expiresAt <= now + EXPIRY_MARGIN_MS };
}

/** The Cursor user id inside a pasted cookie header's session JWT, when it has one. */
export function getCursorUserIdFromCookieHeader(cookieHeader: string): string | null {
  const raw = SESSION_COOKIE_PATTERN.exec(cookieHeader)?.[1];
  if (raw === undefined) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw.trim());
  } catch {
    return null;
  }
  const jwt = decoded.split("::").pop() ?? "";
  return userIdFromSubject(readClaims(jwt)?.sub);
}

function pathApi(platform: NodeJS.Platform): path.PlatformPath {
  return platform === "win32" ? path.win32 : path;
}

/** Cursor's per-user data folder: `%APPDATA%\Cursor` on Windows, Application Support on macOS. */
function cursorDataDir(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, homeDir: string): string {
  if (platform !== "win32") return path.join(homeDir, "Library", "Application Support", "Cursor");
  const roaming = nonBlank(env.APPDATA) ?? path.win32.join(homeDir, "AppData", "Roaming");
  return path.win32.join(roaming, "Cursor");
}

/** Cursor's state database; `TEST_CURSOR_STATE_DB_PATH` or `CURSOR_STATE_DB_PATH` point elsewhere. */
export function resolveCursorStateDbPath(env = process.env, platform = process.platform, homeDir = homedir()): string {
  const override = nonBlank(env.TEST_CURSOR_STATE_DB_PATH) ?? nonBlank(env.CURSOR_STATE_DB_PATH);
  const standard = (): string =>
    pathApi(platform).join(cursorDataDir(env, platform, homeDir), "User", "globalStorage", "state.vscdb");
  return override ?? standard();
}

export function resolveCursorAuthFilePath(env = process.env, platform = process.platform, homeDir = homedir()): string {
  return pathApi(platform).join(cursorDataDir(env, platform, homeDir), "auth.json");
}

export function isCursorAccessTokenUsable(token: string, now: number = Date.now()): boolean {
  return sessionFromToken(token, now)?.expired === false;
}

/** Cursor 3.27+ may store an opaque token instead of a JWT; this extension can only use JWTs. */
export function isCursorAccessTokenJwt(token: string): boolean {
  const segments = token.split(".");
  return segments.length === 3;
}

async function readStateDbToken(dbPath: string, query: CursorQuery): Promise<string | null> {
  if (!existsSync(dbPath)) return null;
  try {
    const [row] = await query(dbPath, STATE_DB_QUERY);
    return nonBlank(row?.value);
  } catch {
    return null;
  }
}

function readAuthFileToken(authFilePath: string): string | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(authFilePath, "utf-8"));
    return parsed && typeof parsed === "object" ? nonBlank((parsed as { accessToken?: unknown }).accessToken) : null;
  } catch {
    return null;
  }
}

/** Raycast supplies executeSQL at the provider boundary. Windows also has an auth.json fallback. */
export async function readCursorAppAccessToken(
  query: CursorQuery,
  options: Partial<CursorFiles> & { now?: number } = {},
): Promise<string | null> {
  const {
    platform = process.platform,
    dbPath = resolveCursorStateDbPath(process.env, platform),
    now = Date.now(),
  } = options;
  const dbToken = await readStateDbToken(dbPath, query);
  if (platform !== "win32" || (dbToken && isCursorAccessTokenUsable(dbToken, now))) return dbToken;
  return readAuthFileToken(options.authFilePath ?? resolveCursorAuthFilePath(process.env, platform)) ?? dbToken;
}

export function resolveCursorAppAuthSession(token: string | null, now = Date.now()): CursorAppAuthSession | null {
  const session = token ? sessionFromToken(token, now) : null;
  return session && { ...session, source: "cursor-app" };
}
