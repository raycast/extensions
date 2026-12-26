import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { decodeJwtPayload } from "./format";

const execFileAsync = promisify(execFile);

function readJsonFile(filePath: string): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function getNestedString(obj: Record<string, unknown> | null, keys: string[]): string | undefined {
  let cur: unknown = obj;
  for (const key of keys) {
    if (typeof cur !== "object" || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return typeof cur === "string" && cur.trim() ? cur.trim() : undefined;
}

export async function runCli(
  command: string,
  args: string[],
  timeoutMs = 8000,
): Promise<{ stdout: string; stderr: string } | null> {
  try {
    const result = await execFileAsync(command, args, {
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 2 * 1024 * 1024,
      env: process.env,
    });
    return { stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  } catch {
    return null;
  }
}

export async function findClaudeToken(): Promise<string | undefined> {
  const envToken = process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim();
  if (envToken) return envToken;

  // Windows / Linux / fallback file
  const credPaths = [
    path.join(os.homedir(), ".claude", ".credentials.json"),
    process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, ".credentials.json") : "",
  ].filter(Boolean);

  for (const credPath of credPaths) {
    const data = readJsonFile(credPath);
    const token =
      getNestedString(data, ["claudeAiOauth", "accessToken"]) ??
      getNestedString(data, ["oauth", "accessToken"]) ??
      getNestedString(data, ["accessToken"]);
    if (token) return token;
  }

  // macOS Keychain fallback
  if (process.platform === "darwin") {
    const out = await runCli("security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], 4000);
    if (out?.stdout) {
      try {
        const parsed = JSON.parse(out.stdout.trim()) as Record<string, unknown>;
        const token =
          getNestedString(parsed, ["claudeAiOauth", "accessToken"]) ?? getNestedString(parsed, ["accessToken"]);
        if (token) return token;
      } catch {
        // Not JSON
      }
    }
  }

  return undefined;
}

export interface CodexCredentials {
  accessToken: string;
  accountId?: string;
}

export function findCodexCredentials(): CodexCredentials | undefined {
  const codexHome = process.env.CODEX_HOME?.trim() || path.join(os.homedir(), ".codex");
  const authPath = path.join(codexHome, "auth.json");
  const data = readJsonFile(authPath);
  if (!data) return undefined;

  const accessToken = getNestedString(data, ["tokens", "access_token"]) ?? getNestedString(data, ["access_token"]);
  if (!accessToken) return undefined;

  let accountId = getNestedString(data, ["tokens", "account_id"]) ?? getNestedString(data, ["account_id"]);

  if (!accountId) {
    const idToken = getNestedString(data, ["tokens", "id_token"]) ?? getNestedString(data, ["id_token"]);
    if (idToken) {
      const payload = decodeJwtPayload(idToken);
      const authClaim = payload?.["https://api.openai.com/auth"];
      if (typeof authClaim === "object" && authClaim !== null) {
        const id = (authClaim as Record<string, unknown>).chatgpt_account_id;
        if (typeof id === "string" && id.trim()) {
          accountId = id.trim();
        }
      }
    }
  }

  return { accessToken, accountId };
}

function getCursorStateDbPaths(): string[] {
  const home = os.homedir();
  const candidates: string[] = [];

  if (process.platform === "win32") {
    if (process.env.APPDATA) {
      candidates.push(path.join(process.env.APPDATA, "Cursor", "User", "globalStorage", "state.vscdb"));
    }
    candidates.push(path.join(home, "AppData", "Roaming", "Cursor", "User", "globalStorage", "state.vscdb"));
  } else if (process.platform === "darwin") {
    candidates.push(
      path.join(home, "Library", "Application Support", "Cursor", "User", "globalStorage", "state.vscdb"),
    );
  } else {
    candidates.push(path.join(home, ".config", "Cursor", "User", "globalStorage", "state.vscdb"));
  }

  return candidates.filter((p) => fs.existsSync(p));
}

async function querySqliteItemTable(dbPath: string, key: string): Promise<string | undefined> {
  // Try Node built-in node:sqlite (Node 22.5+) first, reading via temp copy to avoid Cursor WAL lock
  let tempDbPath: string | undefined;
  try {
    tempDbPath = path.join(os.tmpdir(), `ai-limit-cursor-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
    fs.copyFileSync(dbPath, tempDbPath);
    const walPath = `${dbPath}-wal`;
    if (fs.existsSync(walPath)) {
      try {
        fs.copyFileSync(walPath, `${tempDbPath}-wal`);
      } catch {
        // Ignore WAL copy error
      }
    }

    // Use dynamic require via global eval/Function so esbuild doesn't fail on optional built-in
    const dynamicRequire = new Function("id", "return require(id)") as (id: string) => {
      DatabaseSync?: new (
        p: string,
        opts?: { readOnly?: boolean },
      ) => {
        prepare: (sql: string) => { get: (k: string) => { value?: unknown } | undefined };
        close: () => void;
      };
    };
    const sqliteMod = dynamicRequire("node:sqlite");
    if (sqliteMod?.DatabaseSync) {
      const db = new sqliteMod.DatabaseSync(tempDbPath, { readOnly: true });
      try {
        const row = db.prepare("SELECT value FROM ItemTable WHERE key = ? LIMIT 1").get(key);
        if (typeof row?.value === "string" && row.value.trim()) {
          return row.value.trim();
        }
      } finally {
        db.close();
      }
    }
  } catch {
    // Fall through to sqlite3 CLI
  } finally {
    if (tempDbPath) {
      for (const p of [tempDbPath, `${tempDbPath}-wal`, `${tempDbPath}-shm`]) {
        try {
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  }

  // Fallback to sqlite3 CLI if installed
  const sql = `SELECT value FROM ItemTable WHERE key = '${key.replace(/'/g, "''")}' LIMIT 1;`;
  const out = await runCli("sqlite3", ["-readonly", dbPath, sql], 4000);
  if (out?.stdout) {
    const val = out.stdout.trim();
    if (val) return val;
  }

  return undefined;
}

export async function findCursorToken(): Promise<string | undefined> {
  const envToken = process.env.CURSOR_SESSION_TOKEN?.trim() || process.env.CURSOR_ACCESS_TOKEN?.trim();
  if (envToken) return envToken;

  const dbPaths = getCursorStateDbPaths();
  for (const dbPath of dbPaths) {
    const val = await querySqliteItemTable(dbPath, "cursorAuth/accessToken");
    if (val && val.startsWith("eyJ")) {
      return val;
    }
  }

  return undefined;
}

export async function findGitHubToken(): Promise<string | undefined> {
  const envToken =
    process.env.GITHUB_COPILOT_TOKEN?.trim() || process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
  if (envToken) return envToken;

  // Check Copilot local hosts/apps config files
  const home = os.homedir();
  const configDirs = [
    path.join(home, ".config", "github-copilot"),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "github-copilot") : "",
    process.env.XDG_CONFIG_HOME ? path.join(process.env.XDG_CONFIG_HOME, "github-copilot") : "",
  ].filter(Boolean);

  for (const dir of configDirs) {
    for (const fileName of ["apps.json", "hosts.json"]) {
      const data = readJsonFile(path.join(dir, fileName));
      if (!data) continue;
      for (const value of Object.values(data)) {
        if (typeof value === "object" && value !== null) {
          const token = (value as Record<string, unknown>).oauth_token;
          if (typeof token === "string" && token.trim()) {
            return token.trim();
          }
        }
      }
    }
  }

  // Fallback to GitHub CLI (`gh auth token`)
  const out = await runCli("gh", ["auth", "token"], 4000);
  if (out?.stdout) {
    const token = out.stdout.trim();
    if (token) return token;
  }

  return undefined;
}
