import { type ChildProcessWithoutNullStreams, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAbortError } from "../lib/async";
import { expandHomePath, getDefaultUserAgent, inferTlsBrowserFromUserAgent } from "../lib/cookies";
import { WbError, redactSecrets } from "../lib/format";
import type {
  ExtensionPreferences,
  ResolvedTransportTier,
  TlsBrowserProfile,
  TransportAvailability,
  TransportDetectionSnapshot,
  TransportMode,
} from "../types/wildberries";

const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const NPM_ROOT_CACHE_TTL_MS = 60_000;

export type HeaderTuple = [string, string];

export interface TransportRequest {
  url: string;
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD";
  /** Ordered HTTP headers to preserve browser header ordering in wreq-js and curl-impersonate. */
  headers: HeaderTuple[];
  body?: string;
  timeoutMs: number;
  proxyUrl?: string;
  tlsBrowser: TlsBrowserProfile;
  signal?: AbortSignal;
}

export interface TransportResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  rawSetCookies: string[];
  body: string;
  tier: ResolvedTransportTier;
}

type NodeTlsEngine = "wreq-js" | "impit";

let cachedNpmGlobalRoot: { value: string | null; expiresAt: number } | null = null;
let cachedNodeBin: string | null = null;

function isExistingFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isExistingDir(dirPath: string): boolean {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function isValidTlsPackageDir(dirPath: string, pkgName: NodeTlsEngine): boolean {
  const pkgPath = path.join(dirPath, "package.json");
  if (!isExistingFile(pkgPath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { name?: string };
    return parsed.name === pkgName;
  } catch {
    return false;
  }
}

function readNpmrcGlobalNodeModules(): string | null {
  const candidates: string[] = [];
  const home = os.homedir();
  if (home) candidates.push(path.join(home, ".npmrc"));
  if (process.platform === "win32" && process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, "npm", "etc", "npmrc"));
  }
  for (const rcPath of candidates) {
    if (!isExistingFile(rcPath)) continue;
    try {
      const text = fs.readFileSync(rcPath, "utf8");
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#") || line.startsWith(";")) continue;
        const m = line.match(/^prefix\s*=\s*(.+)$/i);
        if (!m) continue;
        const rawPrefix = m[1].trim().replace(/^["']|["']$/g, "");
        if (!rawPrefix) continue;
        const prefixDir = expandHomePath(rawPrefix);
        const modDirs =
          process.platform === "win32"
            ? [path.join(prefixDir, "node_modules")]
            : [path.join(prefixDir, "lib", "node_modules"), path.join(prefixDir, "node_modules")];
        for (const md of modDirs) {
          if (isExistingDir(md)) return md;
        }
      }
    } catch {
      // ignore unreadable npmrc
    }
  }
  return null;
}

function isNodeBinaryPath(filePath: string): boolean {
  const base = path.basename(filePath).toLowerCase();
  return process.platform === "win32" ? base === "node.exe" : base === "node";
}

/**
 * Resolves a genuine Node.js executable on PATH or standard install locations.
 * Never falls back to a non-Node `process.execPath` (such as Raycast.exe).
 */
export function findNodeExecutable(): string | null {
  if (cachedNodeBin && isExistingFile(cachedNodeBin) && isNodeBinaryPath(cachedNodeBin)) {
    return cachedNodeBin;
  }
  const pathEnv = process.env.PATH || "";
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const exeName = process.platform === "win32" ? "node.exe" : "node";
  const home = os.homedir();
  const extraDirs: string[] = [];

  if (process.platform === "win32") {
    extraDirs.push(
      path.join(process.env.ProgramFiles || "C:\\Program Files", "nodejs"),
      path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "nodejs"),
    );
    if (process.env.NVM_SYMLINK) {
      extraDirs.push(process.env.NVM_SYMLINK);
    }
    const localAppData = process.env.LOCALAPPDATA || (home ? path.join(home, "AppData", "Local") : "");
    if (localAppData) {
      extraDirs.push(path.join(localAppData, "Programs", "nodejs"));
    }
    if (home) {
      extraDirs.push(
        path.join(home, "scoop", "shims"),
        path.join(home, "scoop", "apps", "nodejs", "current"),
        path.join(home, "scoop", "apps", "nodejs-lts", "current"),
        path.join(home, ".volta", "bin"),
      );
    }
  } else {
    extraDirs.push("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin");
    if (home) {
      extraDirs.push(path.join(home, ".volta", "bin"), path.join(home, ".local", "bin"));
    }
  }

  for (const dir of [...dirs, ...extraDirs]) {
    const candidate = path.join(dir, exeName);
    if (isExistingFile(candidate)) {
      cachedNodeBin = candidate;
      return candidate;
    }
  }

  if (process.execPath && isNodeBinaryPath(process.execPath) && isExistingFile(process.execPath)) {
    cachedNodeBin = process.execPath;
    return process.execPath;
  }

  return null;
}

function getNpmGlobalRoot(): string | null {
  const now = Date.now();
  if (cachedNpmGlobalRoot && now < cachedNpmGlobalRoot.expiresAt) {
    return cachedNpmGlobalRoot.value;
  }

  const fromNpmrc = readNpmrcGlobalNodeModules();
  if (fromNpmrc) {
    cachedNpmGlobalRoot = { value: fromNpmrc, expiresAt: now + NPM_ROOT_CACHE_TTL_MS };
    return fromNpmrc;
  }

  try {
    let out = "";
    if (process.platform === "win32") {
      const nodeBin = findNodeExecutable();
      if (nodeBin) {
        const npmCliCandidates = [
          path.join(path.dirname(nodeBin), "node_modules", "npm", "bin", "npm-cli.js"),
          path.join(
            process.env.ProgramFiles || "C:\\Program Files",
            "nodejs",
            "node_modules",
            "npm",
            "bin",
            "npm-cli.js",
          ),
        ];
        const npmCli = npmCliCandidates.find((p) => isExistingFile(p));
        if (npmCli) {
          out = execFileSync(nodeBin, [npmCli, "root", "-g"], {
            encoding: "utf8",
            timeout: 3_500,
            windowsHide: true,
            stdio: ["ignore", "pipe", "ignore"],
          }).trim();
        }
      }
    } else {
      out = execFileSync("npm", ["root", "-g"], {
        encoding: "utf8",
        timeout: 3_500,
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    }
    const resolved = out && isExistingDir(out) ? out : null;
    cachedNpmGlobalRoot = { value: resolved, expiresAt: now + NPM_ROOT_CACHE_TTL_MS };
    return resolved;
  } catch {
    cachedNpmGlobalRoot = { value: null, expiresAt: now + NPM_ROOT_CACHE_TTL_MS };
    return null;
  }
}

/**
 * Resolves a locally or globally installed `wreq-js` or `impit` package directory from:
 * 1. Explicit `tlsModulePath` preference (package folder, `<dir>/<pkg>`, or `<dir>/node_modules/<pkg>`)
 * 2. `NODE_PATH` directories
 * 3. `.npmrc` `prefix=` and standard global npm `node_modules` directories
 * 4. `npm root -g` fallback (via `npm-cli.js` on Windows)
 */
export function findTlsModuleDir(pkgName: NodeTlsEngine, customPath?: string): string | null {
  const candidates: string[] = [];

  if (customPath?.trim()) {
    const expanded = expandHomePath(customPath);
    candidates.push(expanded, path.join(expanded, pkgName), path.join(expanded, "node_modules", pkgName));
  }

  const nodePath = process.env.NODE_PATH?.trim();
  if (nodePath) {
    for (const dir of nodePath.split(path.delimiter).filter(Boolean)) {
      candidates.push(path.join(dir, pkgName));
    }
  }

  const npmrcModules = readNpmrcGlobalNodeModules();
  if (npmrcModules) {
    candidates.push(path.join(npmrcModules, pkgName));
  }

  const nodeBin = findNodeExecutable();
  if (nodeBin) {
    candidates.push(path.join(path.dirname(nodeBin), "node_modules", pkgName));
  }

  const home = os.homedir();
  if (process.platform === "win32") {
    if (process.env.APPDATA) {
      candidates.push(path.join(process.env.APPDATA, "npm", "node_modules", pkgName));
    }
    if (home) {
      candidates.push(path.join(home, ".npm-global", "node_modules", pkgName));
    }
  } else {
    candidates.push(`/opt/homebrew/lib/node_modules/${pkgName}`, `/usr/local/lib/node_modules/${pkgName}`);
    if (home) {
      candidates.push(
        path.join(home, ".npm-global", "lib", "node_modules", pkgName),
        path.join(home, ".npm-global", "node_modules", pkgName),
        path.join(home, ".local", "lib", "node_modules", pkgName),
      );
    }
  }

  const seen = new Set<string>();
  for (const dir of candidates) {
    const norm = path.resolve(dir);
    if (seen.has(norm)) continue;
    seen.add(norm);
    if (isValidTlsPackageDir(norm, pkgName)) return norm;
  }

  if (!customPath?.trim()) {
    const globalRoot = getNpmGlobalRoot();
    if (globalRoot) {
      const fromNpm = path.join(globalRoot, pkgName);
      if (isValidTlsPackageDir(fromNpm, pkgName)) return fromNpm;
    }
  }

  return null;
}

const FIREFOX_CURL_NAMES = ["curl-impersonate-ff", "curl_ff117", "curl_ff116", "curl_ff109", "curl_ff102"];

const CHROME_CURL_NAMES = [
  "curl-impersonate-chrome",
  "curl_chrome116",
  "curl_chrome110",
  "curl_chrome107",
  "curl_chrome104",
  "curl_chrome101",
  "curl_chrome100",
  "curl_chrome99",
  "curl_edge101",
  "curl_edge99",
];

const SAFARI_CURL_NAMES = ["curl_safari15_5", "curl_safari15_3"];

const DYNAMIC_CURL_RE =
  /^(?:curl-impersonate(?:-(?:ff|firefox|chrome|safari|edge))?|curl_(?:ff|chrome|safari|edge)[0-9_]+)(?:\.exe)?$/i;

function isRunnableCurlBinary(filePath: string): boolean {
  if (!isExistingFile(filePath)) return false;
  if (process.platform === "win32") {
    return filePath.toLowerCase().endsWith(".exe");
  }
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function getCustomCurlValidationError(customPath: string | undefined): string | null {
  if (!customPath?.trim()) return null;
  const expanded = expandHomePath(customPath);
  if (!isExistingFile(expanded)) {
    return "Not found at configured curl-impersonate Path";
  }
  if (!isRunnableCurlBinary(expanded)) {
    return process.platform === "win32"
      ? "Configured curl-impersonate Path must be a .exe executable on Windows (not a .bat/.cmd script)"
      : "Configured curl-impersonate Path is not executable";
  }
  return null;
}

export function findCurlImpersonateBinary(
  customPath?: string,
  tlsBrowser: TlsBrowserProfile = "firefox",
): string | null {
  if (customPath?.trim()) {
    const expanded = expandHomePath(customPath);
    return isRunnableCurlBinary(expanded) ? expanded : null;
  }

  const orderedNames =
    tlsBrowser === "chrome"
      ? [...CHROME_CURL_NAMES, ...FIREFOX_CURL_NAMES, ...SAFARI_CURL_NAMES, "curl-impersonate"]
      : [...FIREFOX_CURL_NAMES, ...CHROME_CURL_NAMES, ...SAFARI_CURL_NAMES, "curl-impersonate"];

  const searchDirs: string[] = [];
  const pathEnv = process.env.PATH || "";
  for (const dir of pathEnv.split(path.delimiter).filter(Boolean)) {
    searchDirs.push(dir);
  }
  const home = os.homedir();
  if (process.platform === "win32") {
    if (home) searchDirs.push(path.join(home, ".local", "bin"));
  } else {
    searchDirs.push("/opt/homebrew/bin", "/usr/local/bin");
    if (home) searchDirs.push(path.join(home, ".local", "bin"));
  }

  const uniqueDirs: string[] = [];
  const seenDirs = new Set<string>();
  for (const d of searchDirs) {
    const resolved = path.resolve(d);
    const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
    if (seenDirs.has(key)) continue;
    seenDirs.add(key);
    if (isExistingDir(resolved)) uniqueDirs.push(resolved);
  }

  const ext = process.platform === "win32" ? ".exe" : "";

  for (const name of orderedNames) {
    const binName = ext ? `${name}${ext}` : name;
    for (const dir of uniqueDirs) {
      const candidate = path.join(dir, binName);
      if (isRunnableCurlBinary(candidate)) {
        return candidate;
      }
    }
  }

  const dynamicHits: string[] = [];
  for (const dir of uniqueDirs) {
    try {
      const entries = fs.readdirSync(dir);
      for (const entry of entries) {
        if (!DYNAMIC_CURL_RE.test(entry)) continue;
        const candidate = path.join(dir, entry);
        if (isRunnableCurlBinary(candidate)) {
          dynamicHits.push(candidate);
        }
      }
    } catch {
      // ignore unreadable PATH directory
    }
  }

  if (dynamicHits.length === 0) return null;

  const preferredRe = tlsBrowser === "chrome" ? /chrome|edge/i : /ff|firefox/i;
  dynamicHits.sort((a, b) => {
    const aPref = preferredRe.test(path.basename(a)) ? 0 : 1;
    const bPref = preferredRe.test(path.basename(b)) ? 0 : 1;
    if (aPref !== bPref) return aPref - bPref;
    return path.basename(b).localeCompare(path.basename(a));
  });

  return dynamicHits[0];
}

export function normalizeTransportMode(raw: string | undefined): TransportMode {
  if (raw === "wreq-js" || raw === "impit" || raw === "curl-impersonate" || raw === "fetch") return raw;
  return "auto";
}

export function normalizeTlsBrowser(raw: string | undefined): TlsBrowserProfile {
  return raw === "chrome" ? "chrome" : "firefox";
}

export function resolveEffectiveTlsBrowser(
  configured: string | undefined,
  explicitUserAgent?: string,
): TlsBrowserProfile {
  return inferTlsBrowserFromUserAgent(explicitUserAgent) ?? normalizeTlsBrowser(configured);
}

/** Zero-network local transport availability snapshot for UI and client routing. */
export function detectTransports(
  prefs: ExtensionPreferences,
  sessionUserAgent?: string,
  sessionProxy?: string,
): TransportDetectionSnapshot {
  const configuredMode = normalizeTransportMode(prefs.transportMode);
  const explicitUserAgent = prefs.userAgent?.trim() || sessionUserAgent?.trim() || undefined;
  const tlsBrowser = resolveEffectiveTlsBrowser(prefs.tlsBrowser, explicitUserAgent);

  const wreqDir = findTlsModuleDir("wreq-js", prefs.tlsModulePath);
  const impitDir = findTlsModuleDir("impit", prefs.tlsModulePath);
  const nodeBin = wreqDir || impitDir ? findNodeExecutable() : null;
  const wreqReady = Boolean(wreqDir && nodeBin);
  const impitReady = Boolean(impitDir && nodeBin);

  const customCurlErr = getCustomCurlValidationError(prefs.curlImpersonatePath);
  const curlBin = findCurlImpersonateBinary(prefs.curlImpersonatePath, tlsBrowser);

  const tiers: TransportAvailability[] = [
    {
      tier: "wreq-js",
      available: wreqReady,
      ...(wreqDir ? { resolvedPath: wreqDir } : {}),
      detail: wreqReady
        ? `Detected (${tlsBrowser} TLS/H2 profile)`
        : wreqDir
          ? "Module found, but Node.js executable was not found on PATH"
          : prefs.tlsModulePath?.trim()
            ? "Not found at configured TLS Module Path"
            : "Not installed (install globally with npm install -g wreq-js)",
    },
    {
      tier: "impit",
      available: impitReady,
      ...(impitDir ? { resolvedPath: impitDir } : {}),
      detail: impitReady
        ? `Detected (${tlsBrowser} TLS profile)`
        : impitDir
          ? "Module found, but Node.js executable was not found on PATH"
          : prefs.tlsModulePath?.trim()
            ? "Not found at configured TLS Module Path"
            : "Not installed (install globally with npm install -g impit)",
    },
    {
      tier: "curl-impersonate",
      available: Boolean(curlBin),
      ...(curlBin ? { resolvedPath: curlBin } : {}),
      detail: curlBin ? `Detected (${path.basename(curlBin)})` : customCurlErr || "Not found on PATH",
    },
    {
      tier: "fetch",
      available: true,
      detail: "Built-in Node fetch (zero-setup fallback)",
    },
  ];

  let activeTier: ResolvedTransportTier = "fetch";
  let activeDetail = "Built-in Node fetch";

  if (configuredMode === "wreq-js") {
    activeTier = "wreq-js";
    activeDetail = wreqReady ? `wreq-js (${tlsBrowser} TLS/H2)` : "wreq-js requested (not detected)";
  } else if (configuredMode === "impit") {
    activeTier = "impit";
    activeDetail = impitReady ? `impit (${tlsBrowser} TLS)` : "impit requested (not detected)";
  } else if (configuredMode === "curl-impersonate") {
    activeTier = "curl-impersonate";
    activeDetail = curlBin
      ? `curl-impersonate (${path.basename(curlBin)})`
      : "curl-impersonate requested (not detected)";
  } else if (configuredMode === "fetch") {
    activeTier = "fetch";
    activeDetail = "Built-in Node fetch";
  } else if (wreqReady) {
    activeTier = "wreq-js";
    activeDetail = `Auto -> wreq-js (${tlsBrowser} TLS/H2)`;
  } else if (impitReady) {
    activeTier = "impit";
    activeDetail = `Auto -> impit (${tlsBrowser} TLS)`;
  } else if (curlBin) {
    activeTier = "curl-impersonate";
    activeDetail = `Auto -> curl-impersonate (${path.basename(curlBin)})`;
  } else {
    activeTier = "fetch";
    activeDetail = "Auto -> Built-in Node fetch";
  }

  const proxyConfigured = Boolean(prefs.proxyUrl?.trim() || sessionProxy?.trim());
  const effectiveUserAgent = explicitUserAgent || getDefaultUserAgent(tlsBrowser);

  return {
    configuredMode,
    tlsBrowser,
    activeTier,
    activeDetail,
    tiers,
    proxyConfigured,
    proxyUnsupportedOnActiveTier: proxyConfigured && activeTier === "fetch",
    effectiveUserAgent,
  };
}

// ---------------------------------------------------------------------------
// Tier 1 & 2: Persistent stdin-NDJSON TLS Worker (`wreq-js` or `impit`)
// Strictly stdin-only secrets (zero secrets in argv), 60s idle exit, dynamic ref/unref.
// ---------------------------------------------------------------------------

const TLS_WORKER_IDLE_MS = 60_000;
const MAX_WORKER_LINE_BYTES = MAX_RESPONSE_BYTES * 2;

const TLS_WORKER_SCRIPT = `
const path = require("node:path");
const { createRequire } = require("node:module");
const { pathToFileURL } = require("node:url");

const MAX_BODY_BYTES = ${MAX_RESPONSE_BYTES};
const IDLE_MS = ${TLS_WORKER_IDLE_MS};

async function loadPackage(modulePath) {
  let cjsErr = null;
  try {
    return require(modulePath);
  } catch (err) {
    cjsErr = err;
  }
  try {
    const localReq = createRequire(path.join(modulePath, "package.json"));
    return localReq(modulePath);
  } catch {
    // fall through to ESM dynamic import
  }
  const pkg = require(path.join(modulePath, "package.json"));
  const exp = pkg.exports && pkg.exports["."];
  const entry =
    (typeof exp === "string" ? exp : exp && (exp.import || exp.default || exp.require)) ||
    pkg.module ||
    pkg.main ||
    "index.js";
  const resolved = path.resolve(modulePath, entry);
  try {
    return await import(pathToFileURL(resolved).href);
  } catch (esmErr) {
    throw cjsErr || esmErr;
  }
}

function sendLine(obj) {
  try {
    process.stdout.write(JSON.stringify(obj) + "\\n");
  } catch {
    // Parent stdout closed
  }
}

function getEmulationOs() {
  if (process.platform === "darwin") return "macos";
  if (process.platform === "linux") return "linux";
  return "windows";
}

let engine = null;
let impitClient = null;
let wreqFetch = null;
let wreqTransport = null;
let readyPromise = null;
const inFlight = new Map();
let idleTimer = null;

function bumpIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  if (inFlight.size > 0) return;
  idleTimer = setTimeout(async () => {
    if (inFlight.size === 0) {
      if (wreqTransport && typeof wreqTransport.close === "function") {
        try { await wreqTransport.close(); } catch {}
      }
      process.exit(0);
    }
  }, IDLE_MS);
}

async function handleInit(msg) {
  try {
    engine = msg.engine === "wreq-js" ? "wreq-js" : "impit";
    const mod = await loadPackage(msg.modulePath);

    if (engine === "wreq-js") {
      const fetchFn =
        (typeof mod.fetch === "function" && mod.fetch) ||
        (mod.default && typeof mod.default.fetch === "function" && mod.default.fetch);
      const createTransportFn =
        (typeof mod.createTransport === "function" && mod.createTransport) ||
        (mod.default && typeof mod.default.createTransport === "function" && mod.default.createTransport);
      if (!fetchFn || !createTransportFn) {
        throw new Error("Could not find fetch/createTransport exports in wreq-js module");
      }
      wreqFetch = fetchFn;
      const osName = getEmulationOs();
      const preferredProfile = msg.browser === "chrome" ? "chrome_149" : "firefox_151";
      const fallbackAlias = msg.browser === "chrome" ? "chrome" : "firefox";
      const baseOpts = {
        os: osName,
        ...(msg.proxyUrl ? { proxy: msg.proxyUrl } : {}),
        poolIdleTimeout: 90000,
        poolMaxIdlePerHost: 8,
        connectTimeout: 15000,
      };
      try {
        wreqTransport = await createTransportFn({ ...baseOpts, browser: preferredProfile });
      } catch {
        wreqTransport = await createTransportFn({ ...baseOpts, browser: fallbackAlias });
      }
    } else {
      const Impit = mod.Impit || (mod.default && mod.default.Impit);
      if (!Impit) throw new Error("Could not find Impit export in module");
      impitClient = new Impit({
        browser: msg.browser === "chrome" ? "chrome" : "firefox",
        timeout: 25000,
        followRedirects: false,
        ...(msg.proxyUrl ? { proxyUrl: msg.proxyUrl } : {}),
      });
    }

    sendLine({ type: "ready" });
    bumpIdleTimer();
  } catch (err) {
    sendLine({ type: "init_error", error: String(err && err.message ? err.message : err) });
    process.exit(42);
  }
}

async function handleRequest(msg) {
  const id = msg.id;
  const ac = new AbortController();
  inFlight.set(id, ac);
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }

  try {
    if (readyPromise) await readyPromise;
    let res;
    if (engine === "wreq-js") {
      if (!wreqFetch || !wreqTransport) throw new Error("wreq-js transport not initialized");
      res = await wreqFetch(msg.url, {
        transport: wreqTransport,
        method: msg.method,
        headers: msg.headers,
        redirect: "manual",
        disableDefaultHeaders: true,
        timeout: msg.timeoutMs,
        signal: ac.signal,
        ...(msg.body !== undefined ? { body: msg.body } : {}),
      });
    } else {
      if (!impitClient) throw new Error("impit client not initialized");
      const headerObj = {};
      if (Array.isArray(msg.headers)) {
        for (const pair of msg.headers) {
          if (Array.isArray(pair) && pair.length >= 2) {
            headerObj[String(pair[0])] = String(pair[1]);
          }
        }
      }
      res = await impitClient.fetch(msg.url, {
        method: msg.method,
        headers: headerObj,
        redirect: "manual",
        timeout: msg.timeoutMs,
        signal: ac.signal,
        ...(msg.body !== undefined ? { body: msg.body } : {}),
      });
    }

    const rawSetCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    const headers = {};
    for (const [k, v] of res.headers.entries()) {
      const kl = k.toLowerCase();
      if (kl === "set-cookie") {
        if (rawSetCookies.length === 0) rawSetCookies.push(v);
        continue;
      }
      if (kl in headers) {
        headers[kl] = headers[kl] + ", " + v;
      } else {
        headers[kl] = v;
      }
    }

    let body = "";
    if (msg.method !== "HEAD") {
      const ab = await res.arrayBuffer();
      if (ab.byteLength > MAX_BODY_BYTES) {
        sendLine({ type: "err", id, code: "UPSTREAM_ERROR", error: "Response exceeded 16 MB safety limit." });
        return;
      }
      body = Buffer.from(ab).toString("utf8");
    }

    if (!ac.signal.aborted) {
      sendLine({
        type: "res",
        id,
        status: res.status,
        statusText: res.statusText || "",
        headers,
        rawSetCookies,
        body,
      });
    }
  } catch (err) {
    if (!ac.signal.aborted) {
      sendLine({
        type: "err",
        id,
        code: "NETWORK_ERROR",
        error: String(err && err.message ? err.message : err),
      });
    }
  } finally {
    inFlight.delete(id);
    bumpIdleTimer();
  }
}

let lineBuf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  lineBuf += chunk;
  let nl;
  while ((nl = lineBuf.indexOf("\\n")) >= 0) {
    const raw = lineBuf.slice(0, nl).trim();
    lineBuf = lineBuf.slice(nl + 1);
    if (!raw) continue;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      continue;
    }
    if (msg.type === "init") {
      readyPromise = handleInit(msg);
    } else if (msg.type === "req") {
      void handleRequest(msg);
    } else if (msg.type === "cancel") {
      const ac = inFlight.get(msg.id);
      if (ac) ac.abort();
    }
  }
});

process.stdin.on("end", async () => {
  for (const ac of inFlight.values()) ac.abort();
  if (wreqTransport && typeof wreqTransport.close === "function") {
    try { await wreqTransport.close(); } catch {}
  }
  process.exit(0);
});

process.stdin.on("error", () => {
  process.exit(0);
});

bumpIdleTimer();
`.trim();

interface PendingWorkerCall {
  resolve: (res: TransportResponse) => void;
  reject: (err: unknown) => void;
  cleanup: () => void;
  url: string;
}

class TlsWorkerSession {
  readonly key: string;
  readonly engine: NodeTlsEngine;
  private child: ChildProcessWithoutNullStreams;
  private ready = false;
  private dead = false;
  private nextId = 1;
  private pending = new Map<number, PendingWorkerCall>();
  private stderrBuf = "";
  private stdoutBuf = "";
  private readyResolve!: () => void;
  private readyReject!: (err: unknown) => void;
  private readyPromise: Promise<void>;

  constructor(
    key: string,
    engine: NodeTlsEngine,
    nodeBin: string,
    moduleDir: string,
    browser: TlsBrowserProfile,
    proxyUrl: string | undefined,
    onDead: (self: TlsWorkerSession) => void,
  ) {
    this.key = key;
    this.engine = engine;
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
    this.readyPromise.catch(() => {});

    this.child = spawn(nodeBin, ["-e", TLS_WORKER_SCRIPT], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const markDead = (reason: string, isTransportError: boolean) => {
      if (this.dead) return;
      this.dead = true;
      onDead(this);
      const err = new WbError(redactSecrets(reason), {
        code: isTransportError ? "TRANSPORT_ERROR" : "NETWORK_ERROR",
      });
      if (!this.ready) {
        this.readyReject(err);
      }
      for (const call of this.pending.values()) {
        call.cleanup();
        call.reject(
          new WbError(redactSecrets(reason), {
            code: isTransportError ? "TRANSPORT_ERROR" : "NETWORK_ERROR",
            url: call.url,
          }),
        );
      }
      this.pending.clear();
    };

    this.child.stderr.on("data", (chunk: Buffer) => {
      if (this.stderrBuf.length < 16_384) {
        this.stderrBuf += chunk.toString("utf8");
      }
    });

    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk: string) => {
      this.stdoutBuf += chunk;
      if (this.stdoutBuf.length > MAX_WORKER_LINE_BYTES) {
        this.destroy();
        markDead(`${engine} helper response exceeded safety buffer limit.`, false);
        return;
      }
      let nl: number;
      while ((nl = this.stdoutBuf.indexOf("\n")) >= 0) {
        const line = this.stdoutBuf.slice(0, nl).trim();
        this.stdoutBuf = this.stdoutBuf.slice(nl + 1);
        if (!line) continue;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(line) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (msg.type === "ready") {
          this.ready = true;
          this.readyResolve();
          this.syncRefState();
        } else if (msg.type === "init_error") {
          const detail = typeof msg.error === "string" ? msg.error : "module initialization failed";
          this.destroy();
          markDead(`Failed to load ${engine} module: ${detail}`, true);
        } else if (msg.type === "res" && typeof msg.id === "number") {
          const call = this.pending.get(msg.id);
          if (!call) continue;
          this.pending.delete(msg.id);
          call.cleanup();
          this.syncRefState();
          call.resolve({
            status: Number(msg.status),
            statusText: typeof msg.statusText === "string" ? msg.statusText : "",
            headers: (msg.headers && typeof msg.headers === "object" ? msg.headers : {}) as Record<string, string>,
            rawSetCookies: Array.isArray(msg.rawSetCookies) ? (msg.rawSetCookies as string[]) : [],
            body: typeof msg.body === "string" ? msg.body : "",
            tier: this.engine,
          });
        } else if (msg.type === "err" && typeof msg.id === "number") {
          const call = this.pending.get(msg.id);
          if (!call) continue;
          this.pending.delete(msg.id);
          call.cleanup();
          this.syncRefState();
          const errCode = msg.code === "UPSTREAM_ERROR" ? "UPSTREAM_ERROR" : "NETWORK_ERROR";
          const detail = typeof msg.error === "string" ? msg.error : "request failed";
          call.reject(
            new WbError(redactSecrets(`${engine} request failed: ${detail}`), {
              code: errCode,
              url: call.url,
            }),
          );
        }
      }
    });

    this.child.on("error", (err) => {
      markDead(`Failed to launch ${engine} helper: ${err.message}`, true);
    });

    this.child.on("close", (code) => {
      const detail = this.stderrBuf.trim() || `exit code ${code ?? 1}`;
      markDead(
        this.ready ? `${engine} worker exited unexpectedly: ${detail}` : `Failed to load ${engine} module: ${detail}`,
        !this.ready || code === 42,
      );
    });

    this.child.stdin.on("error", () => {
      // Handled via close/error events
    });

    const initLine = JSON.stringify({
      type: "init",
      engine,
      modulePath: moduleDir,
      browser,
      ...(proxyUrl ? { proxyUrl } : {}),
    });
    this.child.stdin.write(`${initLine}\n`, "utf8");
  }

  private syncRefState(): void {
    if (this.dead) return;
    const setStreamRef = (stream: unknown, refed: boolean) => {
      const s = stream as { ref?: () => void; unref?: () => void } | null | undefined;
      if (refed) s?.ref?.();
      else s?.unref?.();
    };
    const shouldRef = this.pending.size > 0;
    if (shouldRef) {
      this.child.ref();
    } else {
      this.child.unref();
    }
    setStreamRef(this.child.stdin, shouldRef);
    setStreamRef(this.child.stdout, shouldRef);
    setStreamRef(this.child.stderr, shouldRef);
  }

  isAlive(): boolean {
    return !this.dead;
  }

  destroy(): void {
    if (this.dead) return;
    try {
      this.child.stdin.end();
    } catch {
      // ignore
    }
    try {
      this.child.kill();
    } catch {
      // ignore
    }
  }

  async send(req: TransportRequest): Promise<TransportResponse> {
    if (req.signal?.aborted) {
      throw createAbortError(req.signal);
    }
    if (this.dead) {
      throw new WbError(`${this.engine} worker is no longer running.`, { code: "TRANSPORT_ERROR", url: req.url });
    }

    await new Promise<void>((resolve, reject) => {
      if (this.ready) {
        resolve();
        return;
      }
      const initTimer = setTimeout(() => {
        req.signal?.removeEventListener("abort", onAbort);
        this.destroy();
        reject(new WbError(`Timed out initializing ${this.engine} helper.`, { code: "TRANSPORT_ERROR", url: req.url }));
      }, 10_000);
      const onAbort = () => {
        clearTimeout(initTimer);
        reject(createAbortError(req.signal));
      };
      req.signal?.addEventListener("abort", onAbort, { once: true });
      this.readyPromise.then(
        () => {
          clearTimeout(initTimer);
          req.signal?.removeEventListener("abort", onAbort);
          resolve();
        },
        (err) => {
          clearTimeout(initTimer);
          req.signal?.removeEventListener("abort", onAbort);
          reject(err);
        },
      );
    });

    if (req.signal?.aborted) {
      throw createAbortError(req.signal);
    }

    const id = this.nextId++;
    return new Promise<TransportResponse>((resolve, reject) => {
      const sendCancel = () => {
        if (!this.dead && this.child.stdin.writable) {
          try {
            this.child.stdin.write(`${JSON.stringify({ type: "cancel", id })}\n`, "utf8");
          } catch {
            // ignore
          }
        }
      };

      const onAbort = () => {
        const existing = this.pending.get(id);
        if (!existing) return;
        this.pending.delete(id);
        existing.cleanup();
        sendCancel();
        this.syncRefState();
        reject(createAbortError(req.signal));
      };

      const timer = setTimeout(() => {
        const existing = this.pending.get(id);
        if (!existing) return;
        this.pending.delete(id);
        existing.cleanup();
        sendCancel();
        this.syncRefState();
        reject(
          new WbError(`Request timed out after ${Math.round(req.timeoutMs / 1000)}s.`, {
            code: "NETWORK_ERROR",
            url: req.url,
          }),
        );
      }, req.timeoutMs + 4_000);

      const cleanup = () => {
        clearTimeout(timer);
        req.signal?.removeEventListener("abort", onAbort);
      };

      req.signal?.addEventListener("abort", onAbort, { once: true });
      this.pending.set(id, { resolve, reject, cleanup, url: req.url });
      this.syncRefState();

      const reqLine = JSON.stringify({
        type: "req",
        id,
        url: req.url,
        method: req.method,
        headers: req.headers,
        ...(req.body !== undefined ? { body: req.body } : {}),
        timeoutMs: req.timeoutMs,
      });

      try {
        this.child.stdin.write(`${reqLine}\n`, "utf8");
      } catch (err) {
        this.pending.delete(id);
        cleanup();
        this.syncRefState();
        reject(
          new WbError(
            redactSecrets(
              `Failed to write request to ${this.engine} helper: ${err instanceof Error ? err.message : String(err)}`,
            ),
            { code: "NETWORK_ERROR", url: req.url, cause: err },
          ),
        );
      }
    });
  }
}

let activeTlsWorker: TlsWorkerSession | null = null;

function getOrCreateTlsWorker(
  engine: NodeTlsEngine,
  nodeBin: string,
  moduleDir: string,
  browser: TlsBrowserProfile,
  proxyUrl: string | undefined,
): TlsWorkerSession {
  const key = `${engine}\0${nodeBin}\0${moduleDir}\0${browser}\0${proxyUrl || ""}`;
  if (activeTlsWorker && activeTlsWorker.key === key && activeTlsWorker.isAlive()) {
    return activeTlsWorker;
  }
  if (activeTlsWorker) {
    activeTlsWorker.destroy();
    activeTlsWorker = null;
  }
  const worker = new TlsWorkerSession(key, engine, nodeBin, moduleDir, browser, proxyUrl, (deadWorker) => {
    if (activeTlsWorker === deadWorker) {
      activeTlsWorker = null;
    }
  });
  activeTlsWorker = worker;
  return worker;
}

/** Terminates any idle persistent TLS helper worker (for clean shutdown or tests). */
export function closeTlsWorker(): void {
  if (activeTlsWorker) {
    activeTlsWorker.destroy();
    activeTlsWorker = null;
  }
}

async function executeNodeTlsTransport(
  engine: NodeTlsEngine,
  moduleDir: string,
  req: TransportRequest,
): Promise<TransportResponse> {
  const nodeBin = findNodeExecutable();
  if (!nodeBin) {
    throw new WbError(`${engine} module was detected, but no Node.js executable was found to run the helper.`, {
      code: "TRANSPORT_ERROR",
      url: req.url,
      hint: "Ensure Node.js is installed on PATH (or switch HTTP Transport in Extension Preferences).",
    });
  }

  const worker = getOrCreateTlsWorker(engine, nodeBin, moduleDir, req.tlsBrowser, req.proxyUrl?.trim() || undefined);
  return worker.send(req);
}

// ---------------------------------------------------------------------------
// Tier 3: curl-impersonate (strictly stdin `-K -` config, zero secrets in argv)
// ---------------------------------------------------------------------------

function spawnWithStdin(params: {
  command: string;
  args: string[];
  stdinPayload: string;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ stdout: Buffer; stderr: string; exitCode: number }> {
  const { command, args, stdinPayload, timeoutMs, signal } = params;
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn(command, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        child.kill();
      } catch {
        // ignore
      }
      reject(err);
    };

    const onAbort = () => {
      fail(createAbortError(signal));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    const timer = setTimeout(() => {
      fail(
        new WbError(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, {
          code: "NETWORK_ERROR",
        }),
      );
    }, timeoutMs + 4_000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_RESPONSE_BYTES) {
        fail(new WbError("Response exceeded 16 MB safety limit.", { code: "UPSTREAM_ERROR" }));
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on("data", (chunk: Buffer) => {
      if (stderrBytes < 32_768) {
        stderrBytes += chunk.length;
        stderrChunks.push(chunk);
      }
    });

    child.on("error", (err) => {
      fail(err);
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks).toString("utf8").trim(),
        exitCode: code ?? 1,
      });
    });

    child.stdin.on("error", () => {
      // Child may close early; exit handler reports cause
    });
    child.stdin.end(stdinPayload, "utf8");
  });
}

function sanitizeCurlLineValue(value: string, fieldName: string): string {
  if (/[\r\n\0]/.test(value)) {
    throw new WbError(`Invalid control character in ${fieldName}.`, { code: "BAD_REQUEST" });
  }
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Builds a curl `-K -` configuration payload passed strictly over stdin (zero secrets in argv). */
export function buildCurlConfig(req: TransportRequest): string {
  const lines: string[] = [
    "silent",
    "show-error",
    "include",
    "compressed",
    `max-time = ${Math.max(5, Math.ceil(req.timeoutMs / 1000))}`,
    `request = "${sanitizeCurlLineValue(req.method, "HTTP method")}"`,
    `url = "${sanitizeCurlLineValue(req.url, "URL")}"`,
  ];

  if (req.method === "HEAD") {
    lines.push("head");
  }

  if (req.proxyUrl?.trim()) {
    lines.push(`proxy = "${sanitizeCurlLineValue(req.proxyUrl.trim(), "proxy URL")}"`);
  }

  for (const [k, v] of req.headers) {
    const cleanKey = sanitizeCurlLineValue(k.trim(), "header name");
    const cleanVal = sanitizeCurlLineValue(v, `header "${k}"`);
    lines.push(`header = "${cleanKey}: ${cleanVal}"`);
  }

  if (req.body !== undefined && req.method !== "GET" && req.method !== "HEAD") {
    const escapedBody = req.body
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n");
    lines.push(`data-raw = "${escapedBody}"`);
  }

  return `${lines.join("\n")}\n`;
}

export function parseCurlRawResponse(rawBuf: Buffer): {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  rawSetCookies: string[];
  body: string;
} {
  let remaining = rawBuf;

  const findHeaderSplit = (buf: Buffer): { idx: number; sepLen: number } | null => {
    const crlf = buf.indexOf("\r\n\r\n");
    const lf = buf.indexOf("\n\n");
    if (crlf >= 0 && (lf < 0 || crlf < lf)) return { idx: crlf, sepLen: 4 };
    if (lf >= 0) return { idx: lf, sepLen: 2 };
    return null;
  };

  let headerText = "";
  let bodyBuf: Buffer = Buffer.alloc(0);

  for (let pass = 0; pass < 5; pass++) {
    const split = findHeaderSplit(remaining);
    if (!split) {
      throw new WbError("curl-impersonate returned an incomplete HTTP response without header delimiter.", {
        code: "TRANSPORT_ERROR",
      });
    }
    const block = remaining.subarray(0, split.idx).toString("latin1");
    const rest = remaining.subarray(split.idx + split.sepLen);
    const firstLine = block.split(/\r?\n/)[0] || "";
    const statusMatch = firstLine.match(/^HTTP\/[0-9.]+\s+(\d{3})(?:\s+(.*))?$/i);
    if (!statusMatch) {
      throw new WbError("curl-impersonate returned an unrecognized HTTP status line.", {
        code: "TRANSPORT_ERROR",
      });
    }
    const code = Number(statusMatch[1]);
    const isProxyConnect = code === 200 && /connection established/i.test(firstLine);
    const isInformational = code >= 100 && code < 200;

    if ((isProxyConnect || isInformational) && rest.subarray(0, 5).toString("latin1").toUpperCase() === "HTTP/") {
      remaining = rest;
      continue;
    }

    headerText = block;
    bodyBuf = rest;
    break;
  }

  const lines = headerText.split(/\r?\n/);
  const statusLine = lines[0] || "";
  const statusMatch = statusLine.match(/^HTTP\/[0-9.]+\s+(\d{3})(?:\s+(.*))?$/i);
  if (!statusMatch) {
    throw new WbError("Failed to parse HTTP status from curl-impersonate output.", { code: "TRANSPORT_ERROR" });
  }

  const status = Number(statusMatch[1]);
  const statusText = (statusMatch[2] || "").trim();
  const headers: Record<string, string> = {};
  const rawSetCookies: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key === "set-cookie") {
      rawSetCookies.push(val);
    } else if (key in headers) {
      headers[key] = `${headers[key]}, ${val}`;
    } else {
      headers[key] = val;
    }
  }

  return {
    status,
    statusText,
    headers,
    rawSetCookies,
    body: bodyBuf.toString("utf8"),
  };
}

async function executeCurlImpersonateTransport(curlBin: string, req: TransportRequest): Promise<TransportResponse> {
  const configStdin = buildCurlConfig(req);
  let stdout: Buffer;
  let stderr: string;
  let exitCode: number;
  try {
    ({ stdout, stderr, exitCode } = await spawnWithStdin({
      command: curlBin,
      args: ["-K", "-"],
      stdinPayload: configStdin,
      timeoutMs: req.timeoutMs,
      signal: req.signal,
    }));
  } catch (err) {
    if (req.signal?.aborted) throw createAbortError(req.signal);
    if (err instanceof WbError) throw err;
    throw new WbError(
      redactSecrets(`Failed to launch curl-impersonate: ${err instanceof Error ? err.message : String(err)}`),
      {
        code: "TRANSPORT_ERROR",
        url: req.url,
        cause: err,
      },
    );
  }

  if (exitCode !== 0) {
    throw new WbError(redactSecrets(`curl-impersonate request failed: ${stderr || `exit code ${exitCode}`}`), {
      code: "NETWORK_ERROR",
      url: req.url,
    });
  }

  const parsed = parseCurlRawResponse(stdout);
  return {
    ...parsed,
    tier: "curl-impersonate",
  };
}

// ---------------------------------------------------------------------------
// Tier 4: Built-in Node fetch fallback (timeout active through body read)
// ---------------------------------------------------------------------------

async function executeNodeFetchTransport(req: TransportRequest): Promise<TransportResponse> {
  if (req.signal?.aborted) {
    throw createAbortError(req.signal);
  }

  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort(req.signal?.reason);
  };
  req.signal?.addEventListener("abort", onCallerAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, req.timeoutMs);

  try {
    const headerRecord: Record<string, string> = {};
    for (const [k, v] of req.headers) {
      headerRecord[k] = v;
    }

    const res = await fetch(req.url, {
      method: req.method,
      headers: headerRecord,
      ...(req.body !== undefined && req.method !== "GET" && req.method !== "HEAD" ? { body: req.body } : {}),
      redirect: "manual",
      signal: controller.signal,
    });

    const rawSetCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    const headers: Record<string, string> = {};
    for (const [k, v] of res.headers.entries()) {
      const kl = k.toLowerCase();
      if (kl === "set-cookie") {
        if (rawSetCookies.length === 0) rawSetCookies.push(v);
        continue;
      }
      if (kl in headers) {
        headers[kl] = `${headers[kl]}, ${v}`;
      } else {
        headers[kl] = v;
      }
    }

    let body = "";
    if (req.method !== "HEAD") {
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      if (res.body) {
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            totalBytes += value.byteLength;
            if (totalBytes > MAX_RESPONSE_BYTES) {
              await reader.cancel().catch(() => {});
              throw new WbError("Response exceeded 16 MB safety limit.", {
                code: "UPSTREAM_ERROR",
                url: req.url,
              });
            }
            chunks.push(value);
          }
        }
        body = Buffer.concat(chunks).toString("utf8");
      } else {
        body = await res.text();
      }
    }

    return {
      status: res.status,
      statusText: res.statusText || "",
      headers,
      rawSetCookies,
      body,
      tier: "fetch",
    };
  } catch (err) {
    if (req.signal?.aborted) {
      throw createAbortError(req.signal);
    }
    if (timedOut) {
      throw new WbError(`Request timed out after ${Math.round(req.timeoutMs / 1000)}s.`, {
        code: "NETWORK_ERROR",
        url: req.url,
        cause: err,
      });
    }
    if (err instanceof WbError) throw err;
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new WbError(redactSecrets(`Network error: ${rawMsg}`), {
      code: "NETWORK_ERROR",
      url: req.url,
      cause: err,
    });
  } finally {
    clearTimeout(timer);
    req.signal?.removeEventListener("abort", onCallerAbort);
  }
}

// ---------------------------------------------------------------------------
// 4-Tier Auto Transport Router
// ---------------------------------------------------------------------------

/**
 * Executes an HTTP request using the configured 4-tier pure-JS transport:
 * 1. `wreq-js` (global or `tlsModulePath`, persistent stdin-NDJSON worker)
 * 2. `impit` (global or `tlsModulePath`, persistent stdin-NDJSON worker)
 * 3. `curl-impersonate` (on PATH or `curlImpersonatePath`, `-K -` stdin config)
 * 4. Built-in Node `fetch` fallback
 *
 * Refuses silent downgrade to `fetch` when `proxyUrl` is configured or when an installed
 * browser TLS helper fails to initialize.
 */
export async function sendViaTransport(prefs: ExtensionPreferences, req: TransportRequest): Promise<TransportResponse> {
  const mode = normalizeTransportMode(prefs.transportMode);
  const hasProxy = Boolean(req.proxyUrl?.trim());
  const wreqDir = mode === "auto" || mode === "wreq-js" ? findTlsModuleDir("wreq-js", prefs.tlsModulePath) : null;
  const impitDir = mode === "auto" || mode === "impit" ? findTlsModuleDir("impit", prefs.tlsModulePath) : null;
  const customCurlErr =
    mode === "auto" || mode === "curl-impersonate" ? getCustomCurlValidationError(prefs.curlImpersonatePath) : null;
  const curlBin =
    mode === "auto" || mode === "curl-impersonate"
      ? findCurlImpersonateBinary(prefs.curlImpersonatePath, req.tlsBrowser)
      : null;

  if (mode === "wreq-js") {
    if (!wreqDir) {
      throw new WbError("wreq-js transport is selected, but wreq-js was not found.", {
        code: "TRANSPORT_ERROR",
        hint: "Install wreq-js globally (`npm install -g wreq-js`), set TLS Module Path in Extension Preferences, or switch HTTP Transport to Auto.",
      });
    }
    return executeNodeTlsTransport("wreq-js", wreqDir, req);
  }

  if (mode === "impit") {
    if (!impitDir) {
      throw new WbError("impit transport is selected, but impit was not found.", {
        code: "TRANSPORT_ERROR",
        hint: "Install impit globally (`npm install -g impit`), set TLS Module Path in Extension Preferences, or switch HTTP Transport to Auto.",
      });
    }
    return executeNodeTlsTransport("impit", impitDir, req);
  }

  if (mode === "curl-impersonate") {
    if (!curlBin) {
      throw new WbError(
        customCurlErr || "curl-impersonate transport is selected, but no curl-impersonate executable was found.",
        {
          code: "TRANSPORT_ERROR",
          hint: "Install curl-impersonate on PATH, set a valid curl-impersonate executable in Extension Preferences, or switch HTTP Transport to Auto.",
        },
      );
    }
    return executeCurlImpersonateTransport(curlBin, req);
  }

  if (mode === "fetch") {
    if (hasProxy) {
      throw new WbError("Built-in Node fetch does not support HTTP/SOCKS Proxy URL.", {
        code: "TRANSPORT_ERROR",
        hint: "Switch HTTP Transport to Auto/wreq-js/impit/curl-impersonate to use a proxy, or clear Proxy URL in Extension Preferences.",
      });
    }
    return executeNodeFetchTransport(req);
  }

  // Auto mode: wreq-js -> impit -> curl-impersonate -> built-in fetch
  let lastTransportErr: WbError | null = null;

  if (wreqDir) {
    try {
      return await executeNodeTlsTransport("wreq-js", wreqDir, req);
    } catch (err) {
      if (req.signal?.aborted) throw createAbortError(req.signal);
      if (!(err instanceof WbError) || err.code !== "TRANSPORT_ERROR") {
        throw err;
      }
      lastTransportErr = err;
    }
  }

  if (impitDir) {
    try {
      return await executeNodeTlsTransport("impit", impitDir, req);
    } catch (err) {
      if (req.signal?.aborted) throw createAbortError(req.signal);
      if (!(err instanceof WbError) || err.code !== "TRANSPORT_ERROR") {
        throw err;
      }
      lastTransportErr = err;
    }
  }

  if (curlBin) {
    try {
      return await executeCurlImpersonateTransport(curlBin, req);
    } catch (err) {
      if (req.signal?.aborted) throw createAbortError(req.signal);
      if (!(err instanceof WbError) || err.code !== "TRANSPORT_ERROR") {
        throw err;
      }
      lastTransportErr = err;
    }
  }

  if (hasProxy) {
    throw new WbError(
      lastTransportErr
        ? `${lastTransportErr.message} Refusing to fall back to built-in fetch while Proxy URL is configured.`
        : customCurlErr
          ? `${customCurlErr}. Refusing to fall back to built-in fetch while Proxy URL is configured.`
          : "Proxy URL is configured, but none of wreq-js, impit, or curl-impersonate are available. Refusing to send requests directly without your proxy.",
      {
        code: "TRANSPORT_ERROR",
        hint: "Install wreq-js (`npm install -g wreq-js`), impit (`npm install -g impit`), or curl-impersonate to route traffic through your proxy, or clear Proxy URL in Extension Preferences.",
      },
    );
  }

  if (lastTransportErr) {
    throw new WbError(
      `${lastTransportErr.message} Refusing to silently fall back to built-in Node fetch while a browser TLS helper is installed.`,
      {
        code: "TRANSPORT_ERROR",
        url: req.url,
        hint: "Fix your wreq-js / impit / curl-impersonate setup (ensure Node.js is on PATH or reinstall `npm install -g wreq-js`), or explicitly set HTTP Transport to Built-in Node fetch in Extension Preferences.",
        cause: lastTransportErr,
      },
    );
  }

  if (customCurlErr) {
    throw new WbError(
      `${customCurlErr}. Refusing to silently fall back to built-in Node fetch while curl-impersonate Path is explicitly configured.`,
      {
        code: "TRANSPORT_ERROR",
        url: req.url,
        hint: "Set a valid curl-impersonate executable path in Extension Preferences, clear curl-impersonate Path to auto-detect, or explicitly select Built-in Node fetch.",
      },
    );
  }

  return executeNodeFetchTransport(req);
}
