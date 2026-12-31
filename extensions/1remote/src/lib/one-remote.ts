import { environment, getPreferenceValues } from "@raycast/api";
import { runPowerShellScript } from "@raycast/utils";
import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type ServerJson = Record<string, unknown> & {
  DisplayName?: string;
  Address?: string;
  Port?: string;
  UserName?: string;
  Domain?: string;
  Tags?: string[];
  Note?: string;
  ColorHex?: string;
  IconBase64?: string;
};

export interface Connection {
  id: string;
  protocol: string;
  classVersion: string;
  json: ServerJson;
  name: string;
  address: string;
  port: string;
  userName: string;
  tags: string[];
  note: string;
  lastConnected?: number;
}

export interface LoadedConnections {
  /** The database the connections were read from. Writes only go to this file. */
  dbPath: string;
  connections: Connection[];
  skipped: number;
}

export interface EditableFields {
  DisplayName: string;
  Address: string;
  Port: string;
  UserName: string;
  Domain?: string;
  Tags: string[];
  Note: string;
  ColorHex: string;
}

const SERVERS_TIMESTAMP_KEY = "UpdateTimestamp_Servers";
const CONNECTION_GONE = "Connection no longer exists in the 1Remote database.";

function readJsonFile<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").trimStart()) as T;
  } catch {
    return undefined;
  }
}

const EXE_NAME = "1Remote.exe";

const isExe = (file: string | undefined): file is string =>
  !!file && path.basename(file).toLowerCase() === EXE_NAME.toLowerCase() && fs.existsSync(file);

function runQuiet(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { encoding: "utf8", windowsHide: true, timeout: 5000 }, (error, stdout) =>
      resolve(error ? "" : stdout),
    );
  });
}

// 1Remote registers itself here when "start with Windows" is enabled.
async function findInAutostart(): Promise<string | undefined> {
  const output = await runQuiet("reg", [
    "query",
    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    "/v",
    "1Remote",
  ]);
  const match = output.match(/REG_\w+\s+"?([^"\r\n]+?\.exe)"?/i);
  return match?.[1];
}

async function findInKnownFolders(): Promise<string | undefined> {
  const env = process.env;
  const candidates = [
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs", "1Remote", EXE_NAME),
    env.ProgramFiles && path.join(env.ProgramFiles, "1Remote", EXE_NAME),
    env["ProgramFiles(x86)"] && path.join(env["ProgramFiles(x86)"], "1Remote", EXE_NAME),
    path.join(os.homedir(), "scoop", "apps", "1remote", "current", EXE_NAME),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Microsoft", "WindowsApps", EXE_NAME),
  ];
  return candidates.find((candidate) => isExe(candidate || undefined)) || undefined;
}

// Slower fallback: running process, then desktop / start menu shortcuts.
async function findViaPowerShell(): Promise<string | undefined> {
  const script = `
$p = Get-Process -Name 1Remote -ErrorAction SilentlyContinue | Where-Object Path | Select-Object -First 1 -ExpandProperty Path
if ($p) { $p; exit }
$shell = New-Object -ComObject WScript.Shell
$dirs = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('StartMenu'), [Environment]::GetFolderPath('CommonStartMenu'), [Environment]::GetFolderPath('Startup'))
Get-ChildItem -Path $dirs -Filter '*1Remote*.lnk' -Recurse -ErrorAction SilentlyContinue |
  ForEach-Object { $shell.CreateShortcut($_.FullName).TargetPath } |
  Where-Object { $_ -like '*1Remote.exe' } | Select-Object -First 1`;
  try {
    // The script goes in through stdin, where PowerShell only runs a multi-line statement after a blank line.
    const output = await runPowerShellScript(`${script}\n\n`, { timeout: 5000 });
    return output.trim().split(/\r?\n/)[0]?.trim() || undefined;
  } catch {
    return undefined;
  }
}

async function findOnPath(): Promise<string | undefined> {
  return (await runQuiet("where.exe", [EXE_NAME])).split(/\r?\n/)[0]?.trim() || undefined;
}

let resolvedExePath: string | undefined;
let pendingExePath: Promise<string> | undefined;

export async function getExePath(): Promise<string> {
  const { exePath } = getPreferenceValues<Preferences>();
  if (exePath) {
    if (isExe(exePath)) return exePath;
    throw new Error(`1Remote.exe not found at "${exePath}". Fix or clear the path in the extension preferences.`);
  }
  if (isExe(resolvedExePath)) return resolvedExePath;

  // Share one discovery run between concurrent callers.
  pendingExePath ??= discoverExePath().finally(() => (pendingExePath = undefined));
  return pendingExePath;
}

async function discoverExePath(): Promise<string> {
  const cacheFile = path.join(environment.supportPath, "exe-path.txt");
  const cached = await fs.promises.readFile(cacheFile, "utf8").then(
    (text) => text.trim(),
    () => undefined,
  );
  if (isExe(cached)) return (resolvedExePath = cached);

  for (const finder of [findInAutostart, findInKnownFolders, findViaPowerShell, findOnPath]) {
    const found = await finder();
    if (isExe(found)) {
      await fs.promises.mkdir(environment.supportPath, { recursive: true });
      await fs.promises.writeFile(cacheFile, found);
      return (resolvedExePath = found);
    }
  }
  throw new Error(
    "Could not find 1Remote.exe automatically. Start 1Remote once or set the path in the extension preferences.",
  );
}

// Mirrors 1Remote's AppInit: portable mode keeps everything next to the exe, otherwise %APPDATA% / %LOCALAPPDATA%.
async function getAppPaths() {
  const exeDir = path.dirname(await getExePath());
  const isPortable =
    !fs.existsSync(path.join(exeDir, "FORCE_INTO_APPDATA_MODE")) &&
    (fs.existsSync(path.join(exeDir, "FORCE_INTO_PORTABLE_MODE")) || fs.existsSync(path.join(exeDir, "1Remote.json")));
  if (isPortable) return { exeDir, baseDir: exeDir, localityBaseDir: exeDir };
  const appData = process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
  const localAppData = process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local");
  return { exeDir, baseDir: path.join(appData, "1Remote"), localityBaseDir: path.join(localAppData, "1Remote") };
}

export async function getDbPath(): Promise<string> {
  const { dbPath } = getPreferenceValues<Preferences>();
  if (dbPath) {
    if (fs.existsSync(dbPath)) return dbPath;
    throw new Error(`1Remote database not found at "${dbPath}". Fix or clear the path in the extension preferences.`);
  }
  const { exeDir, baseDir } = await getAppPaths();
  const profile = readJsonFile<{ SqliteDatabasePath?: string }>(path.join(baseDir, "1Remote.json"));
  // 1Remote sets its working directory to the exe folder, so relative paths start there, even in AppData mode.
  const resolved = profile?.SqliteDatabasePath
    ? path.resolve(exeDir, profile.SqliteDatabasePath)
    : path.join(baseDir, "1Remote.db");
  if (!fs.existsSync(resolved)) throw new Error(`1Remote database not found at "${resolved}".`);
  return resolved;
}

async function readConnectRecords(): Promise<Record<string, number>> {
  const { localityBaseDir } = await getAppPaths();
  const file = path.join(localityBaseDir, ".locality", ".connection_records.json");
  return readJsonFile<{ ConnectRecodes?: Record<string, number> }>(file)?.ConnectRecodes ?? {};
}

function openDb(dbPath: string, readOnly: boolean): DatabaseSync {
  const db = new DatabaseSync(dbPath, { readOnly });
  db.exec("PRAGMA busy_timeout = 5000");
  return db;
}

async function withWriteTransaction(dbPath: string, work: (db: DatabaseSync) => void) {
  if ((await getDbPath()) !== dbPath) {
    throw new Error("1Remote now uses a different database. Nothing was changed. Try again from the reloaded list.");
  }
  const db = openDb(dbPath, false);
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      work(db);
      // 1Remote polls this value and reloads its server list when it changes.
      db.prepare("INSERT OR REPLACE INTO Configs (Key, Value) VALUES (?, ?)").run(
        SERVERS_TIMESTAMP_KEY,
        Date.now().toString(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}

interface ServerRow {
  Id: string;
  Protocol: string;
  ClassVersion: string;
  Json: string;
}

// Does not pass on the parser's error, because its message quotes the row's content.
function parseServerJson(text: string): ServerJson | undefined {
  try {
    const json: unknown = JSON.parse(text);
    return typeof json === "object" && json !== null && !Array.isArray(json) ? (json as ServerJson) : undefined;
  } catch {
    return undefined;
  }
}

function readServer(db: DatabaseSync, id: string): { row: ServerRow; json: ServerJson } {
  const row = db.prepare("SELECT Id, Protocol, ClassVersion, Json FROM Servers WHERE Id = ?").get(id) as
    ServerRow | undefined;
  if (!row) throw new Error(CONNECTION_GONE);
  const json = parseServerJson(row.Json);
  if (!json) throw new Error("The data of this connection in the 1Remote database is not valid.");
  return { row, json };
}

function toConnection(row: ServerRow, json: ServerJson, records: Record<string, number>): Connection {
  return {
    id: row.Id,
    protocol: row.Protocol,
    classVersion: row.ClassVersion,
    json,
    name: json.DisplayName || row.Id,
    address: json.Address ?? "",
    port: json.Port ?? "",
    userName: json.UserName ?? "",
    tags: Array.isArray(json.Tags) ? json.Tags : [],
    note: json.Note ?? "",
    lastConnected: records[row.Id],
  };
}

export async function loadConnections(): Promise<LoadedConnections> {
  const records = await readConnectRecords();
  const dbPath = await getDbPath();
  const db = openDb(dbPath, true);
  try {
    const rows = db.prepare("SELECT Id, Protocol, ClassVersion, Json FROM Servers").all() as unknown as ServerRow[];
    const connections: Connection[] = [];
    for (const row of rows) {
      const json = parseServerJson(row.Json);
      if (json) connections.push(toConnection(row, json, records));
      else console.error(`Skipped connection ${row.Id}: its data is not valid`);
    }
    connections.sort((a, b) => (b.lastConnected ?? 0) - (a.lastConnected ?? 0) || a.name.localeCompare(b.name));
    return { dbPath, connections, skipped: rows.length - connections.length };
  } finally {
    db.close();
  }
}

/** Writes only the given fields. Everything else in the row stays as it is stored. */
export async function updateConnection(dbPath: string, id: string, fields: Partial<EditableFields>) {
  await withWriteTransaction(dbPath, (db) => {
    const { json } = readServer(db, id);
    const { Domain, ...rest } = fields;
    Object.assign(json, rest);
    if (Domain !== undefined && "Domain" in json) json.Domain = Domain;
    db.prepare("UPDATE Servers SET Json = ? WHERE Id = ?").run(JSON.stringify(json), id);
  });
}

export async function duplicateConnection(dbPath: string, sourceId: string, newName: string): Promise<string> {
  const id = newUlid();
  await withWriteTransaction(dbPath, (db) => {
    const { row, json } = readServer(db, sourceId);
    db.prepare("INSERT INTO Servers (Id, Protocol, ClassVersion, Json) VALUES (?, ?, ?, ?)").run(
      id,
      row.Protocol,
      row.ClassVersion,
      JSON.stringify({ ...json, DisplayName: newName }),
    );
  });
  return id;
}

export async function deleteConnection(dbPath: string, id: string) {
  await withWriteTransaction(dbPath, (db) => {
    const { changes } = db.prepare("DELETE FROM Servers WHERE Id = ?").run(id);
    if (!changes) throw new Error(CONNECTION_GONE);
  });
}

async function launch(args: string[]): Promise<void> {
  const exe = await getExePath();
  return new Promise<void>((resolve, reject) => {
    // Portable 1Remote resolves its data folder from the working directory.
    const child = spawn(exe, args, { cwd: path.dirname(exe), detached: true, stdio: "ignore", windowsHide: false });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export const connect = (connection: Connection) => launch([`ULID:${connection.id}`]);
export const connectTag = (tag: string) => launch([`#${tag}`]);
export const activate1Remote = () => launch([]);

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function newUlid(): string {
  let time = Date.now();
  let timePart = "";
  for (let i = 0; i < 10; i++) {
    timePart = CROCKFORD[time % 32] + timePart;
    time = Math.floor(time / 32);
  }
  const random = randomBytes(16);
  let randomPart = "";
  for (let i = 0; i < 16; i++) randomPart += CROCKFORD[random[i] % 32];
  return timePart + randomPart;
}

export function getIconPath(connection: Connection, cacheDir: string): string | undefined {
  const base64 = connection.json.IconBase64;
  if (!base64) return undefined;
  const hash = createHash("md5").update(base64).digest("hex");
  const file = path.join(cacheDir, "icons", `${hash}.png`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(base64, "base64"));
  }
  return file;
}
