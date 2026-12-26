import { execFileSync } from "child_process";
import * as fs from "fs";
import { createRequire } from "module";
import * as os from "os";
import * as path from "path";
import { pathToFileURL } from "url";

function getOpencodeAuthFilePath(): string {
  const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return process.env.TEST_OPENCODE_AUTH_PATH || path.join(dataHome, "opencode", "auth.json");
}

function getOpencodeDbPath(): string {
  // OPENCODE_DB can be relative to the data directory, where auth.json also lives.
  return path.resolve(path.dirname(getOpencodeAuthFilePath()), process.env.OPENCODE_DB ?? "opencode.db");
}

interface OpencodeAuthEntry {
  key?: string;
  access?: string;
  refresh?: string;
  expires?: number;
  type?: string;
}

type OpencodeAuthFile = Record<string, OpencodeAuthEntry>;

// Provider keys renamed in OpenCode 2.x. Logins imported from auth.json keep the old key.
const RENAMED_PROVIDER_KEYS: Record<string, string> = {
  "kimi-for-coding": "kimi-code-plan-cn",
};

// OpenCode records this once it has copied auth.json into the database. From then on it ignores the file.
const LEGACY_IMPORT_MIGRATION = "20260805200742_import_legacy_credentials";

// SQLite errors for a database from before that import, which has no credentials in the form read here.
const LEGACY_DB_ERROR = /no such table: (migration|credential)|no such column: c\.integration_id/;

// Same order OpenCode uses to pick the selected credential of an integration. The LEFT JOIN keeps one row with a null
// value when nothing matches, so `imported` is always returned.
function credentialQuery(integrationIds: string[]): string {
  const ids = integrationIds.map((id) => `'${id.replaceAll("'", "''")}'`).join(", ");
  return `SELECT m.imported, c.value
    FROM (SELECT EXISTS (SELECT 1 FROM migration WHERE id = '${LEGACY_IMPORT_MIGRATION}') AS imported) m
    LEFT JOIN credential c ON c.integration_id IN (${ids})
    ORDER BY c.active DESC, c.time_created DESC, c.id DESC
    LIMIT 1;`;
}

interface OpencodeCredentialRow {
  imported: number;
  value: string | null;
}

// Not executeSQL from @raycast/utils: it imports @raycast/api, which auth modules can't load in the Node tests.
function queryCredential(dbPath: string, query: string): OpencodeCredentialRow {
  if (process.platform === "win32") {
    const { DatabaseSync } = createRequire(process.execPath)("node:sqlite") as typeof import("node:sqlite");
    const database = new DatabaseSync(dbPath, { readOnly: true });
    try {
      return database.prepare(query).get() as unknown as OpencodeCredentialRow;
    } finally {
      database.close();
    }
  }
  // The database is in WAL mode. Once OpenCode exits there is no -wal file, and sqlite3 can then only open it
  // read-only as immutable.
  const source = fs.existsSync(`${dbPath}-wal`) ? dbPath : `${pathToFileURL(dbPath).href}?immutable=1`;
  // -init /dev/null skips the user's ~/.sqliterc, which can change the output.
  const output = execFileSync("/usr/bin/sqlite3", ["-init", "/dev/null", "-readonly", "-json", source, query], {
    encoding: "utf-8",
    timeout: 1000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return (JSON.parse(output) as OpencodeCredentialRow[])[0];
}

/**
 * Reads a credential from the database OpenCode 2.x uses instead of auth.json.
 * Returns null when OpenCode has no usable login or the database can't be read right now, and undefined when auth.json
 * is still the source of truth.
 */
function readOpencodeDbToken(providerKey: string): string | null | undefined {
  const dbPath = getOpencodeDbPath();
  if (!fs.existsSync(dbPath)) return undefined;
  try {
    const keys = [RENAMED_PROVIDER_KEYS[providerKey], providerKey].filter(Boolean);
    const { imported, value } = queryCredential(dbPath, credentialQuery(keys));
    if (value === null) return imported ? null : undefined;
    // The selected login can have no token, e.g. when another tool manages it. Another account must not replace it.
    const entry = JSON.parse(value) as OpencodeAuthEntry;
    return (entry.key ?? entry.access ?? "").trim() || null;
  } catch (error) {
    // After any other error, such as a locked database, auth.json could bring back a login that was removed.
    // The error is not logged because it can carry query output, which holds API keys.
    return LEGACY_DB_ERROR.test(String(error)) ? undefined : null;
  }
}

/**
 * Reads a credential from OpenCode: the 2.x database first, then the 1.x auth.json.
 * 2.x imports auth.json once and never updates it, so after that import the file is ignored.
 * For most providers, returns `entry.key`.
 * For github-copilot, returns `entry.access` (OAuth token).
 *
 * @param providerKey - Top-level key in auth.json (e.g. "kimi-for-coding", "synthetic", "github-copilot")
 * @returns The token string, or null if not found / unreadable
 */
export function readOpencodeAuthToken(providerKey: string): string | null {
  const dbToken = readOpencodeDbToken(providerKey);
  if (dbToken !== undefined) return dbToken;

  try {
    const authFile = getOpencodeAuthFilePath();
    if (!fs.existsSync(authFile)) return null;
    const raw = fs.readFileSync(authFile, "utf-8");
    const parsed = JSON.parse(raw) as OpencodeAuthFile;
    const entry = parsed[providerKey];
    if (!entry) return null;
    // GitHub Copilot uses "access"; all others use "key"
    const token = (entry.key ?? entry.access ?? "").trim();
    return token || null;
  } catch (error) {
    console.error(`Failed to read opencode auth for ${providerKey}:`, error);
    return null;
  }
}
