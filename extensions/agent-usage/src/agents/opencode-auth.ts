import { execFileSync } from "child_process";
import * as fs from "fs";
import { createRequire } from "module";
import * as os from "os";
import * as path from "path";
import { pathToFileURL } from "url";

function getOpencodeAuthFilePath(): string {
  return process.env.TEST_OPENCODE_AUTH_PATH || path.join(os.homedir(), ".local", "share", "opencode", "auth.json");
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

// Same order OpenCode uses to pick the selected credential of an integration.
const CREDENTIAL_QUERY =
  "SELECT integration_id, value FROM credential ORDER BY active DESC, time_created DESC, id DESC;";

interface OpencodeCredentialRow {
  integration_id: string | null;
  value: string;
}

// Not executeSQL from @raycast/utils: it imports @raycast/api, which auth modules can't load in the Node tests.
function queryCredentialRows(dbPath: string): OpencodeCredentialRow[] {
  if (process.platform === "win32") {
    const { DatabaseSync } = createRequire(process.execPath)("node:sqlite") as typeof import("node:sqlite");
    const database = new DatabaseSync(dbPath, { readOnly: true });
    try {
      return database.prepare(CREDENTIAL_QUERY).all() as unknown as OpencodeCredentialRow[];
    } finally {
      database.close();
    }
  }
  // The database is in WAL mode. Once OpenCode exits there is no -wal file, and sqlite3 can then only open it
  // read-only as immutable.
  const source = fs.existsSync(`${dbPath}-wal`) ? dbPath : `${pathToFileURL(dbPath).href}?immutable=1`;
  const output = execFileSync("/usr/bin/sqlite3", ["-readonly", "-json", source, CREDENTIAL_QUERY], {
    encoding: "utf-8",
    timeout: 1000,
    stdio: ["ignore", "pipe", "ignore"],
  });
  return output.trim() ? (JSON.parse(output) as OpencodeCredentialRow[]) : [];
}

/** Reads a credential from the database OpenCode 2.x uses instead of auth.json. */
function readOpencodeDbToken(providerKey: string): string | null {
  const dbPath = path.join(path.dirname(getOpencodeAuthFilePath()), "opencode.db");
  if (!fs.existsSync(dbPath)) return null;
  try {
    const rows = queryCredentialRows(dbPath);
    for (const key of [RENAMED_PROVIDER_KEYS[providerKey], providerKey]) {
      const row = key && rows.find((candidate) => candidate.integration_id === key);
      if (!row) continue;
      const entry = JSON.parse(row.value) as OpencodeAuthEntry;
      const token = (entry.key ?? entry.access ?? "").trim();
      if (token) return token;
    }
    return null;
  } catch {
    // Older OpenCode 1.x databases have no credential table. Those logins are in auth.json.
    // The error is not logged because it can carry query output, which holds API keys.
    return null;
  }
}

/**
 * Reads a credential from OpenCode: the 2.x database first, then the 1.x auth.json.
 * 2.x imports auth.json once and never updates it, so the file can hold an outdated key.
 * For most providers, returns `entry.key`.
 * For github-copilot, returns `entry.access` (OAuth token).
 *
 * @param providerKey - Top-level key in auth.json (e.g. "kimi-for-coding", "synthetic", "github-copilot")
 * @returns The token string, or null if not found / unreadable
 */
export function readOpencodeAuthToken(providerKey: string): string | null {
  const dbToken = readOpencodeDbToken(providerKey);
  if (dbToken) return dbToken;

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
