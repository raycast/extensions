import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  LaunchType,
  environment,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";

const execFileAsync = promisify(execFile);

export function getServBayRoot(): string {
  const prefs = getPreferenceValues<Preferences>();
  const custom = prefs.servbayPath?.trim();
  return custom || "/Applications/ServBay";
}

export function getServBayAppPath(): string {
  const prefs = getPreferenceValues<Preferences>();
  return prefs.servbayAppPath?.trim() || "/Applications/ServBay.app";
}

export function getServBayPaths() {
  const root = getServBayRoot();
  return {
    root,
    ctl: path.join(root, "script", "servbayctl"),
    pkg: path.join(root, "package"),
    logs: path.join(root, "logs"),
    db: path.join(root, "db"),
    tmp: path.join(root, "tmp"),
  };
}

export function isServBayInstalled(): boolean {
  const { root, ctl } = getServBayPaths();
  try {
    return fs.existsSync(root) && fs.existsSync(ctl);
  } catch {
    return false;
  }
}

export function defaultPgUser(): string {
  try {
    return os.userInfo().username;
  } catch {
    return "postgres";
  }
}

export interface ServBayService {
  id: string;
  service: string;
  ctlVersion: string;
  displayName: string;
  category: "Database" | "Web & PHP" | "Cache & Network";
  installedVersion: string;
  defaultPort?: number;
  running: boolean;
  pid: number | null;
  rssBytes: number;
  ports: number[];
  logPaths: string[];
  connectionHint?: string;
}

export interface RuntimeInfo {
  id: string;
  name: string;
  majorVersion: string;
  version: string;
  binaryPath: string;
}

export interface PortProcess {
  port: number;
  pid: number;
  command: string;
  address: string;
  rssBytes: number;
}

export interface LocalDatabase {
  engine: "postgresql" | "mysql";
  engineVersion: string;
  engineRunning: boolean;
  name: string;
  sizeLabel: string;
  sizeBytes: number;
}

interface ProcEntry {
  pid: number;
  ppid: number;
  rssKb: number;
  comm: string;
}

function safeReaddir(dir: string): string[] {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

function readPatchDirVersion(majorDir: string): string {
  const entries = safeReaddir(majorDir).filter(
    (name) => !name.startsWith(".") && name !== "current",
  );
  if (entries.length === 0) return "";
  return entries.sort().reverse()[0];
}

function getVersionCachePath(): string {
  return path.join(environment.supportPath, "version-cache.json");
}

function loadVersionCache(): Record<
  string,
  { mtimeMs: number; version: string }
> {
  try {
    return JSON.parse(fs.readFileSync(getVersionCachePath(), "utf-8"));
  } catch {
    return {};
  }
}

function saveVersionCache(
  cache: Record<string, { mtimeMs: number; version: string }>,
): void {
  try {
    fs.mkdirSync(environment.supportPath, { recursive: true });
    fs.writeFileSync(getVersionCachePath(), JSON.stringify(cache), "utf-8");
  } catch {
    // Ignore cache write errors if supportPath is unavailable.
  }
}

async function readBinaryVersion(
  binPath: string,
  args: string[],
  regex: RegExp,
): Promise<string> {
  if (!fs.existsSync(binPath)) return "";
  try {
    const mtimeMs = Math.floor(fs.statSync(binPath).mtimeMs);
    const cache = loadVersionCache();
    const cached = cache[binPath];
    if (cached && cached.mtimeMs === mtimeMs && cached.version) {
      return cached.version;
    }

    const { stdout, stderr } = await execFileAsync(binPath, args, {
      timeout: 3000,
    });
    const text = `${stdout}\n${stderr}`;
    const match = text.match(regex);
    const version = match ? match[1] : text.trim().split("\n")[0] || "";
    if (version) {
      cache[binPath] = { mtimeMs, version };
      saveVersionCache(cache);
    }
    return version;
  } catch {
    return "";
  }
}

async function runServBayCtl(
  args: string[],
  timeout = 25000,
): Promise<{ stdout: string; stderr: string; code: number }> {
  const { ctl } = getServBayPaths();
  return new Promise((resolve, reject) => {
    execFile(ctl, args, { timeout }, (err, stdout, stderr) => {
      if (err && (err as NodeJS.ErrnoException).code === "ENOENT") {
        reject(new Error(`servbayctl not found at ${ctl}`));
        return;
      }
      const exitCode =
        err && typeof (err as { code?: unknown }).code === "number"
          ? (err as { code: number }).code
          : err
            ? 1
            : 0;
      resolve({
        stdout: String(stdout ?? ""),
        stderr: String(stderr ?? ""),
        code: exitCode,
      });
    });
  });
}

async function getProcessTable(): Promise<Map<number, ProcEntry>> {
  const map = new Map<number, ProcEntry>();
  try {
    const { stdout } = await execFileAsync(
      "/bin/ps",
      ["-axo", "pid=,ppid=,rss=,comm="],
      { timeout: 3000 },
    );
    for (const raw of stdout.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const match = line.match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/);
      if (!match) continue;
      const pid = Number(match[1]);
      map.set(pid, {
        pid,
        ppid: Number(match[2]),
        rssKb: Number(match[3]),
        comm: path.basename(match[4].trim()),
      });
    }
  } catch {
    // Ignore ps failures and fall back to zeroed resource metrics.
  }
  return map;
}

function sumTreeRssBytes(
  rootPid: number,
  procs: Map<number, ProcEntry>,
): number {
  let totalKb = procs.get(rootPid)?.rssKb ?? 0;
  for (const entry of procs.values()) {
    if (entry.ppid === rootPid) {
      totalKb += entry.rssKb;
    }
  }
  return totalKb * 1024;
}

async function getListeningPortsByPid(): Promise<
  Map<number, { port: number; address: string }[]>
> {
  const result = new Map<number, { port: number; address: string }[]>();
  try {
    const { stdout } = await execFileAsync(
      "/usr/sbin/lsof",
      ["-Pan", "-iTCP", "-sTCP:LISTEN"],
      { timeout: 4000 },
    );
    const lines = stdout.split("\n").slice(1);
    for (const line of lines) {
      if (!line.trim()) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length < 9) continue;
      const pid = Number(parts[1]);
      const nameCol = parts[8];
      const portMatch = nameCol.match(/:(\d+)$/);
      if (!pid || !portMatch) continue;
      const port = Number(portMatch[1]);
      const list = result.get(pid) ?? [];
      if (!list.some((x) => x.port === port)) {
        list.push({ port, address: nameCol });
        result.set(pid, list);
      }
    }
  } catch {
    // lsof exits with 1 when no matching sockets are open for current user.
  }
  return result;
}

function findExistingLogs(candidates: string[]): string[] {
  return candidates.filter((p) => {
    try {
      return fs.existsSync(p) && fs.statSync(p).isFile();
    } catch {
      return false;
    }
  });
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export async function listServBayServices(): Promise<ServBayService[]> {
  if (!isServBayInstalled()) return [];

  const { pkg, logs, tmp } = getServBayPaths();
  const prefs = getPreferenceValues<Preferences>();
  const pgUser = prefs.pgUser?.trim() || defaultPgUser();
  const mysqlUser = prefs.mysqlUser?.trim() || "root";

  const candidates: Omit<
    ServBayService,
    "running" | "pid" | "rssBytes" | "ports"
  >[] = [];

  const multiDefs: {
    service: string;
    label: string;
    category: ServBayService["category"];
    defaultPort?: number;
    logsFor: (major: string) => string[];
    connFor: (major: string) => string | undefined;
  }[] = [
    {
      service: "mysql",
      label: "MySQL",
      category: "Database",
      defaultPort: 3306,
      logsFor: (m) => [
        path.join(logs, "mysql", `${m}.err`),
        path.join(logs, "mysql", `${m}.log`),
      ],
      connFor: (m) =>
        `mysql://${mysqlUser}@127.0.0.1:3306 (socket: ${path.join(tmp, `mysql-${m}.sock`)})`,
    },
    {
      service: "mariadb",
      label: "MariaDB",
      category: "Database",
      defaultPort: 3306,
      logsFor: (m) => [
        path.join(logs, "mariadb", `${m}.err`),
        path.join(logs, "mariadb", `${m}.log`),
      ],
      connFor: (m) =>
        `mysql://${mysqlUser}@127.0.0.1:3306 (socket: ${path.join(tmp, `mariadb-${m}.sock`)})`,
    },
    {
      service: "postgresql",
      label: "PostgreSQL",
      category: "Database",
      defaultPort: 5432,
      logsFor: (m) => [
        path.join(logs, "postgresql", `postgresql-${m}.log`),
        path.join(logs, "postgresql", `init-${m}.log`),
      ],
      connFor: () => `postgresql://${pgUser}@localhost:5432/postgres`,
    },
    {
      service: "mongodb",
      label: "MongoDB",
      category: "Database",
      defaultPort: 27017,
      logsFor: (m) => [path.join(logs, "mongodb", `${m}.log`)],
      connFor: () => "mongodb://127.0.0.1:27017",
    },
    {
      service: "php",
      label: "PHP-FPM",
      category: "Web & PHP",
      logsFor: (m) => [
        path.join(logs, "php", m, "php-fpm.log"),
        path.join(logs, "php", m, "errors.log"),
      ],
      connFor: (m) => path.join(pkg, "tmp", `php-cgi-${m}.sock`),
    },
  ];

  for (const def of multiDefs) {
    const base = path.join(pkg, def.service);
    const majors = safeReaddir(base)
      .filter((name) => !name.startsWith(".") && name !== "current")
      .filter((name) => {
        try {
          return fs.statSync(path.join(base, name)).isDirectory();
        } catch {
          return false;
        }
      })
      .sort();

    for (const major of majors) {
      const patch = readPatchDirVersion(path.join(base, major));
      if (!patch) continue;
      candidates.push({
        id: `${def.service}-${major}`,
        service: def.service,
        ctlVersion: major,
        displayName: `${def.label} ${major}`,
        category: def.category,
        installedVersion: patch,
        defaultPort: def.defaultPort,
        logPaths: findExistingLogs(def.logsFor(major)),
        connectionHint: def.connFor(major),
      });
    }
  }

  const singleDefs: {
    service: string;
    displayName: string;
    category: ServBayService["category"];
    binPath: string;
    verArgs: string[];
    verRegex: RegExp;
    defaultPort?: number;
    logs: string[];
    connectionHint?: string;
  }[] = [
    {
      service: "caddy",
      displayName: "Caddy",
      category: "Web & PHP",
      binPath: path.join(pkg, "bin", "caddy"),
      verArgs: ["version"],
      verRegex: /v?(\d+\.\d+\.\d+)/,
      defaultPort: 443,
      logs: [
        path.join(logs, "caddy", "error.log"),
        path.join(logs, "caddy", "info.log"),
        path.join(logs, "caddy", "servbay.host.log"),
      ],
      connectionHint: "https://servbay.host",
    },
    {
      service: "redis",
      displayName: "Redis",
      category: "Cache & Network",
      binPath: path.join(pkg, "bin", "redis-server"),
      verArgs: ["--version"],
      verRegex: /v=(\d+\.\d+\.\d+)/,
      defaultPort: 6379,
      logs: [path.join(logs, "redis", "redis.log")],
      connectionHint: "redis://127.0.0.1:6379",
    },
    {
      service: "memcached",
      displayName: "Memcached",
      category: "Cache & Network",
      binPath: path.join(pkg, "bin", "memcached"),
      verArgs: ["-h"],
      verRegex: /memcached\s+(\d+\.\d+\.\d+)/i,
      defaultPort: 11211,
      logs: [path.join(logs, "memcached", "memcached.log")],
      connectionHint: "127.0.0.1:11211",
    },
    {
      service: "dnsmasq",
      displayName: "dnsmasq",
      category: "Cache & Network",
      binPath: path.join(pkg, "sbin", "dnsmasq"),
      verArgs: ["-v"],
      verRegex: /version\s+(\d+\.\d+)/i,
      defaultPort: 53,
      logs: [path.join(logs, "dnsmasq", "dnsmasq.log")],
    },
  ];

  for (const s of singleDefs) {
    if (!fs.existsSync(s.binPath)) continue;
    const ver = await readBinaryVersion(s.binPath, s.verArgs, s.verRegex);
    candidates.push({
      id: s.service,
      service: s.service,
      ctlVersion: "-all",
      displayName: s.displayName,
      category: s.category,
      installedVersion: ver,
      defaultPort: s.defaultPort,
      logPaths: findExistingLogs(s.logs),
      connectionHint: s.connectionHint,
    });
  }

  const statuses = await Promise.all(
    candidates.map(async (c) => {
      const { stdout, stderr } = await runServBayCtl(
        ["status", c.service, c.ctlVersion],
        5000,
      );
      const out = `${stdout}\n${stderr}`;
      const match = out.match(/\b(UP|DOWN)\s+with\s+PID\s+(-?\d+)/i);
      if (match) {
        const isUp = match[1].toUpperCase() === "UP";
        const firstPid = Number(match[2]);
        return {
          running: isUp && firstPid > 0,
          pid: isUp && firstPid > 0 ? firstPid : null,
        };
      }
      return { running: false, pid: null };
    }),
  );

  // Snapshot process table AFTER status checks so transient short-lived CLI probes are already gone
  const [procs, portsByPid] = await Promise.all([
    getProcessTable(),
    getListeningPortsByPid(),
  ]);

  return candidates.map((c, idx) => {
    const st = statuses[idx];
    const alive = Boolean(st.running && st.pid && procs.has(st.pid));
    const pid = alive ? st.pid : null;
    const rssBytes = alive && pid ? sumTreeRssBytes(pid, procs) : 0;
    const pidPorts =
      alive && pid ? (portsByPid.get(pid)?.map((x) => x.port) ?? []) : [];
    const ports =
      pidPorts.length > 0
        ? pidPorts
        : alive && c.defaultPort
          ? [c.defaultPort]
          : [];
    return {
      ...c,
      running: alive,
      pid,
      rssBytes,
      ports,
    };
  });
}

export async function refreshMenuBarSilently(): Promise<void> {
  try {
    await launchCommand({ name: "menubar", type: LaunchType.Background });
  } catch {
    // Menu bar command may be disabled by the user in Raycast preferences.
  }
}

export async function controlService(
  action: "start" | "stop" | "restart" | "reload",
  service: string,
  ctlVersion: string,
): Promise<string> {
  const { stdout, stderr, code } = await runServBayCtl(
    [action, service, ctlVersion],
    25000,
  );
  const out = `${stdout}\n${stderr}`.trim();

  // ServBay shell scripts return exit code 1 with "SKIP" when a service is already in the target state
  const reachedTarget =
    action === "stop"
      ? /\bDOWN\s+with\s+PID\b/i.test(out) && !/\bFAIL\b/i.test(out)
      : /\bUP\s+with\s+PID\b/i.test(out) && !/\bFAIL\b/i.test(out);

  if (code !== 0 && !reachedTarget) {
    throw new Error(
      out ||
        `servbayctl ${action} ${service} ${ctlVersion} exited with code ${code}`,
    );
  }

  await refreshMenuBarSilently();
  return out;
}

export async function stopAllServices(): Promise<string> {
  const services = await listServBayServices();
  const active = services.filter((s) => s.running);
  if (active.length === 0) {
    await refreshMenuBarSilently();
    return "All services already stopped.";
  }

  const results = await Promise.allSettled(
    active.map((s) => controlService("stop", s.service, s.ctlVersion)),
  );
  const failed = active
    .filter((_, i) => results[i].status === "rejected")
    .map((s) => s.displayName);
  await refreshMenuBarSilently();
  if (failed.length > 0) {
    throw new Error(`Could not stop: ${failed.join(", ")}`);
  }
  return results
    .map((r) => (r.status === "fulfilled" ? r.value : ""))
    .join("\n");
}

export async function startDatabaseStack(
  services?: ServBayService[],
): Promise<string[]> {
  const all = services ?? (await listServBayServices());
  const dbs = all.filter((s) => s.category === "Database");
  const toStart = dbs.filter((s) => !s.running);
  await Promise.all(
    toStart.map((db) => controlService("start", db.service, db.ctlVersion)),
  );
  await refreshMenuBarSilently();
  return dbs.map((d) => d.displayName);
}

export async function stopDatabaseStack(
  services?: ServBayService[],
): Promise<string[]> {
  const all = services ?? (await listServBayServices());
  const runningDbs = all.filter((s) => s.category === "Database" && s.running);
  await Promise.all(
    runningDbs.map((db) => controlService("stop", db.service, db.ctlVersion)),
  );
  await refreshMenuBarSilently();
  return runningDbs.map((d) => d.displayName);
}

export function readServiceLogTail(logPath: string, maxLines = 120): string {
  const TAIL_BYTES = 256 * 1024;
  try {
    const fd = fs.openSync(logPath, "r");
    try {
      const { size } = fs.fstatSync(fd);
      const length = Math.min(size, TAIL_BYTES);
      const buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, size - length);
      const lines = buffer.toString("utf-8").split("\n");
      return lines.slice(-maxLines).join("\n").trim() || "(Log file is empty)";
    } finally {
      fs.closeSync(fd);
    }
  } catch (err) {
    return `Unable to read log file: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export async function listInstalledRuntimes(): Promise<RuntimeInfo[]> {
  if (!isServBayInstalled()) return [];

  const { pkg } = getServBayPaths();
  const runtimes: RuntimeInfo[] = [];

  const phpBase = path.join(pkg, "php");
  for (const mv of safeReaddir(phpBase).filter(
    (n) => !n.startsWith(".") && n !== "current",
  )) {
    const ver = readPatchDirVersion(path.join(phpBase, mv));
    if (ver) {
      runtimes.push({
        id: `php-${mv}`,
        name: "PHP",
        majorVersion: mv,
        version: ver,
        binaryPath: path.join(phpBase, mv, "current", "bin", "php"),
      });
    }
  }

  const nodeBase = path.join(pkg, "node");
  for (const mv of safeReaddir(nodeBase).filter(
    (n) => !n.startsWith(".") && n !== "current",
  )) {
    const ver = readPatchDirVersion(path.join(nodeBase, mv));
    if (ver) {
      runtimes.push({
        id: `node-${mv}`,
        name: "Node.js",
        majorVersion: mv,
        version: ver,
        binaryPath: path.join(nodeBase, mv, "current", "bin", "node"),
      });
    }
  }

  const bunBase = path.join(pkg, "bun");
  for (const mv of safeReaddir(bunBase).filter(
    (n) => !n.startsWith(".") && n !== "current",
  )) {
    const ver = readPatchDirVersion(path.join(bunBase, mv));
    if (ver) {
      runtimes.push({
        id: `bun-${mv}`,
        name: "Bun",
        majorVersion: mv,
        version: ver,
        binaryPath: path.join(bunBase, mv, "current", "bun"),
      });
    }
  }

  const goBase = path.join(pkg, "go");
  for (const mv of safeReaddir(goBase).filter(
    (n) => !n.startsWith(".") && n !== "current",
  )) {
    const ver = readPatchDirVersion(path.join(goBase, mv));
    if (ver) {
      runtimes.push({
        id: `go-${mv}`,
        name: "Go",
        majorVersion: mv,
        version: ver,
        binaryPath: path.join(goBase, mv, "current", "bin", "go"),
      });
    }
  }

  const composerBin = path.join(pkg, "bin", "composer");
  if (fs.existsSync(composerBin)) {
    const ver = await readBinaryVersion(
      composerBin,
      ["--version"],
      /Composer version\s+(\S+)/i,
    );
    runtimes.push({
      id: "composer",
      name: "Composer",
      majorVersion: "2",
      version: ver || "2.x",
      binaryPath: composerBin,
    });
  }

  return runtimes;
}

export async function listActivePorts(): Promise<PortProcess[]> {
  const [procs, byPid] = await Promise.all([
    getProcessTable(),
    getListeningPortsByPid(),
  ]);
  const rows: PortProcess[] = [];

  for (const [pid, endpoints] of byPid.entries()) {
    const proc = procs.get(pid);
    const rssBytes = (proc?.rssKb ?? 0) * 1024;
    const command = proc?.comm ?? `pid-${pid}`;
    for (const ep of endpoints) {
      rows.push({
        port: ep.port,
        pid,
        command,
        address: ep.address,
        rssBytes,
      });
    }
  }

  return rows.sort((a, b) => a.port - b.port);
}

export async function killProcessByPid(pid: number): Promise<void> {
  process.kill(pid, "SIGTERM");
}

function getDirectorySizeBytes(dirPath: string): number {
  let total = 0;
  for (const entry of safeReaddir(dirPath)) {
    const full = path.join(dirPath, entry);
    try {
      const st = fs.lstatSync(full);
      if (st.isFile()) {
        total += st.size;
      } else if (st.isDirectory()) {
        total += getDirectorySizeBytes(full);
      }
    } catch {
      // Skip unreadable entries.
    }
  }
  return total;
}

const MYSQL_SYSTEM_DIRS = new Set([
  "#innodb_redo",
  "#innodb_temp",
  "mysql",
  "performance_schema",
  "sys",
  "information_schema",
]);

export async function listLocalDatabases(): Promise<LocalDatabase[]> {
  if (!isServBayInstalled()) return [];

  const { pkg, db: dbRoot, tmp } = getServBayPaths();
  const prefs = getPreferenceValues<Preferences>();
  const services = await listServBayServices();
  const dbs: LocalDatabase[] = [];

  const pgServices = services.filter((s) => s.service === "postgresql");
  for (const pg of pgServices) {
    const psqlBin = path.join(
      pkg,
      "postgresql",
      pg.ctlVersion,
      "current",
      "bin",
      "psql",
    );
    if (pg.running && fs.existsSync(psqlBin)) {
      try {
        const pgUser = prefs.pgUser?.trim() || defaultPgUser();
        const pgPassword = prefs.pgPassword || "ServBay.dev";
        const { stdout } = await execFileAsync(
          psqlBin,
          [
            "-h",
            tmp,
            "-p",
            "5432",
            "-U",
            pgUser,
            "-d",
            "postgres",
            "-Atc",
            "SELECT datname || '|' || pg_database_size(datname) FROM pg_database WHERE datistemplate = false ORDER BY datname;",
          ],
          {
            timeout: 5000,
            env: { ...process.env, PGPASSWORD: pgPassword },
          },
        );
        for (const line of stdout.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const [name, rawBytes] = trimmed.split("|");
          if (!name || name === "postgres") continue;
          const sizeBytes = Number(rawBytes) || 0;
          dbs.push({
            engine: "postgresql",
            engineVersion: pg.ctlVersion,
            engineRunning: true,
            name,
            sizeBytes,
            sizeLabel: formatBytes(sizeBytes),
          });
        }
      } catch {
        // Fall through if credentials differ.
      }
    }
  }

  // MySQL databases read directly from data directory so listing works without root password
  const mysqlServices = services.filter((s) => s.service === "mysql");
  for (const my of mysqlServices) {
    const dataDir = path.join(dbRoot, "mysql", my.ctlVersion);
    const entries = safeReaddir(dataDir).filter(
      (name) => !name.startsWith(".") && !MYSQL_SYSTEM_DIRS.has(name),
    );
    for (const entry of entries.sort()) {
      const full = path.join(dataDir, entry);
      try {
        if (!fs.statSync(full).isDirectory()) continue;
        const sizeBytes = getDirectorySizeBytes(full);
        dbs.push({
          engine: "mysql",
          engineVersion: my.ctlVersion,
          engineRunning: my.running,
          name: entry,
          sizeBytes,
          sizeLabel: formatBytes(sizeBytes),
        });
      } catch {
        // Ignore inaccessible dirs.
      }
    }
  }

  return dbs;
}

export async function createPostgreSqlDatabase(
  dbName: string,
  version = "18",
): Promise<void> {
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(
      "Database name may only contain letters, numbers, and underscores.",
    );
  }
  const { pkg, tmp } = getServBayPaths();
  const prefs = getPreferenceValues<Preferences>();
  const pgUser = prefs.pgUser?.trim() || defaultPgUser();
  const pgPassword = prefs.pgPassword || "ServBay.dev";
  const psqlBin = path.join(
    pkg,
    "postgresql",
    version,
    "current",
    "bin",
    "psql",
  );
  await execFileAsync(
    psqlBin,
    [
      "-h",
      tmp,
      "-p",
      "5432",
      "-U",
      pgUser,
      "-d",
      "postgres",
      "-c",
      `CREATE DATABASE "${dbName}";`,
    ],
    {
      timeout: 8000,
      env: { ...process.env, PGPASSWORD: pgPassword },
    },
  );
}

const PROTECTED_DATABASES = new Set([
  "postgres",
  "template0",
  "template1",
  "mysql",
  "sys",
  "information_schema",
  "performance_schema",
]);

function assertDroppable(dbName: string): void {
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(
      "Database name may only contain letters, numbers, and underscores.",
    );
  }
  if (PROTECTED_DATABASES.has(dbName.toLowerCase())) {
    throw new Error(`"${dbName}" is a system database and cannot be dropped.`);
  }
}

export async function dropPostgreSqlDatabase(
  dbName: string,
  version = "18",
): Promise<void> {
  assertDroppable(dbName);
  const { pkg, tmp } = getServBayPaths();
  const prefs = getPreferenceValues<Preferences>();
  const pgUser = prefs.pgUser?.trim() || defaultPgUser();
  const pgPassword = prefs.pgPassword || "ServBay.dev";
  const psqlBin = path.join(
    pkg,
    "postgresql",
    version,
    "current",
    "bin",
    "psql",
  );
  await execFileAsync(
    psqlBin,
    [
      "-h",
      tmp,
      "-p",
      "5432",
      "-U",
      pgUser,
      "-d",
      "postgres",
      "-c",
      `DROP DATABASE "${dbName}" WITH (FORCE);`,
    ],
    {
      timeout: 8000,
      env: { ...process.env, PGPASSWORD: pgPassword },
    },
  );
}

export async function dropMySqlDatabase(
  dbName: string,
  version = "8.0",
): Promise<void> {
  assertDroppable(dbName);
  const { pkg, tmp } = getServBayPaths();
  const prefs = getPreferenceValues<Preferences>();
  const mysqlUser = prefs.mysqlUser?.trim() || "root";
  const mysqlBin = path.join(pkg, "mysql", version, "current", "bin", "mysql");
  const sock = path.join(tmp, `mysql-${version}.sock`);
  await execFileAsync(
    mysqlBin,
    [`--socket=${sock}`, "-u", mysqlUser, "-e", `DROP DATABASE \`${dbName}\`;`],
    {
      timeout: 8000,
      env: { ...process.env, MYSQL_PWD: prefs.mysqlPassword ?? "" },
    },
  );
}

export async function createMySqlDatabaseDirect(
  dbName: string,
  version = "8.0",
): Promise<boolean> {
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(
      "Database name may only contain letters, numbers, and underscores.",
    );
  }
  const { pkg, tmp } = getServBayPaths();
  const prefs = getPreferenceValues<Preferences>();
  if (!prefs.mysqlPassword) {
    return false;
  }
  const mysqlUser = prefs.mysqlUser?.trim() || "root";
  const mysqlBin = path.join(pkg, "mysql", version, "current", "bin", "mysql");
  const sock = path.join(tmp, `mysql-${version}.sock`);
  await execFileAsync(
    mysqlBin,
    [
      `--socket=${sock}`,
      "-u",
      mysqlUser,
      "-e",
      `CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
    ],
    {
      timeout: 8000,
      env: { ...process.env, MYSQL_PWD: prefs.mysqlPassword },
    },
  );
  return true;
}
