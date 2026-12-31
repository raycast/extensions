import { getPreferenceValues } from "@raycast/api";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";

const RAYCAST_UTM = "?utm_source=raycast&utm_medium=extension";

export const PHOSPHENE_DOWNLOAD_DISPLAY = "https://phosphene.video/download/";
export const PHOSPHENE_SITE_URL = `https://phosphene.video/${RAYCAST_UTM}`;
export const PHOSPHENE_DOWNLOAD_URL = `https://phosphene.video/download/${RAYCAST_UTM}`;
export const PHOSPHENE_DOCS_URL = `https://phosphene.video/docs/agent-tools/${RAYCAST_UTM}`;
export const PHOSPHENE_BENCHMARKS_URL = `https://phosphene.video/benchmarks/${RAYCAST_UTM}`;
export const PHOSPHENE_HOMEBREW_COMMAND = "brew install --cask mrbizarro/phosphene/phosphene";

const PINOKIO_PORT = 8198;
const DEV_PORT = 8199;
const MAC_APP_PORT_START = 8930;
const MAC_APP_PORT_END = 8999;

export const TERMINAL_JOB_STATES = new Set(["done", "failed", "cancelled", "stopped", "error"]);

export interface PhospheneEngineInfo {
  available?: boolean;
  qualities?: string[];
  lengths?: string[];
}

export interface PhospheneStudioInfo {
  app: string;
  url?: string;
  version?: string;
  distribution?: string;
  legacy?: boolean;
  pro?: {
    active?: boolean;
    plan?: string;
  };
  engines?: Record<string, PhospheneEngineInfo | undefined>;
}

export interface DiscoveredStudio {
  url: string;
  source: "preference" | "env" | "discovery" | "port-scan";
  info: PhospheneStudioInfo;
}

export interface PhospheneJobProgress {
  pct?: number;
  phase_label?: string;
  remaining_sec?: number;
}

export interface PhospheneJobParams {
  mode?: string;
  engine?: string;
  engine_override?: string;
  music_engine?: string;
  music_style?: string;
  music_title?: string;
  music_instrumental?: boolean | string;
  prompt?: string;
  text?: string;
  aspect?: string;
  size?: string;
  quality?: string;
  h3_quality?: string;
  h3_length?: string;
  duration?: number | string;
  preset_label?: string;
  label?: string;
  candidate_paths?: Array<string | { path?: string }>;
}

export interface PhospheneJobRow {
  id: string;
  status?: string;
  group?: "running" | "queued" | "history";
  queued_at?: string;
  started_at?: string;
  finished_at?: string;
  elapsed_sec?: number;
  error?: string;
  warning?: string;
  output_path?: string;
  output_paths?: Array<string | { path?: string }>;
  outputs?: Array<string | { path?: string }>;
  paths?: Array<string | { path?: string }>;
  progress?: PhospheneJobProgress;
  params?: PhospheneJobParams;
}

export interface PhospheneJobsSnapshot {
  studio: DiscoveredStudio;
  running: PhospheneJobRow[];
  queued: PhospheneJobRow[];
  history: PhospheneJobRow[];
  paused: boolean;
}

export class PhospheneApiError extends Error {
  readonly status?: number;
  readonly detail?: Record<string, unknown>;

  constructor(message: string, status?: number, detail?: Record<string, unknown>) {
    super(message);
    this.name = "PhospheneApiError";
    this.status = status;
    this.detail = detail;
  }
}

export class PhospheneNotRunningError extends PhospheneApiError {
  constructor(
    message = "Phosphene is not running on this Mac. Open Phosphene.app (or start Phosphene in Pinokio), then try again.",
  ) {
    super(message);
    this.name = "PhospheneNotRunningError";
  }
}

export class PhospheneLicenceRequiredError extends PhospheneApiError {
  readonly studioUrl: string;

  constructor(message: string, studioUrl: string, detail?: Record<string, unknown>) {
    super(
      `${message} Open Phosphene Studio on this Mac to read and accept that model's license once before queuing it.`,
      451,
      detail,
    );
    this.name = "PhospheneLicenceRequiredError";
    this.studioUrl = studioUrl;
  }
}

export function getExtensionPreferences(): Preferences {
  try {
    return getPreferenceValues<Preferences>();
  } catch {
    return {};
  }
}

export function findInstalledPhospheneApp(): string | null {
  const home = os.homedir();
  const candidates = ["/Applications/Phosphene.app", path.join(home, "Applications", "Phosphene.app")];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible directory checks.
    }
  }
  return null;
}

export function hasPinokioPhospheneInstall(): boolean {
  const apiDir = path.join(os.homedir(), "pinokio", "api");
  try {
    if (!fs.existsSync(apiDir)) {
      return false;
    }
    const entries = fs.readdirSync(apiDir);
    return entries.some((name) => name.toLowerCase().includes("phosphene"));
  } catch {
    return false;
  }
}

function isPidAlive(rawPid: unknown): boolean {
  if (typeof rawPid === "boolean") {
    return false;
  }
  const pid = Number(rawPid);
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return code === "EPERM";
  }
}

function checkPortOpen(port: number, timeoutMs = 150): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(ok);
      }
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, "127.0.0.1");
  });
}

function sanitizeStatusJson(raw: string): string {
  // /status can carry control characters from multiline prompts; strip unsafe ASCII control bytes.
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    out += code < 32 && code !== 9 && code !== 10 && code !== 13 ? " " : raw[i];
  }
  return out;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 3000): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const text = await res.text();
    const data = text ? JSON.parse(sanitizeStatusJson(text)) : {};
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeStudioUrl(rawUrl: string, timeoutMs = 2500): Promise<PhospheneStudioInfo | null> {
  const baseUrl = rawUrl.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return null;
  }
  try {
    const { status, data } = await fetchJsonWithTimeout(`${baseUrl}/agents/info`, timeoutMs);
    if (status === 200 && data && typeof data === "object" && (data as Record<string, unknown>).app === "phosphene") {
      return { ...(data as PhospheneStudioInfo), url: baseUrl };
    }
    if (status !== 404) {
      return null;
    }
  } catch {
    // Fall through to legacy /pro/status check only if connection succeeded with 404; otherwise return null below.
  }

  try {
    const { status, data } = await fetchJsonWithTimeout(`${baseUrl}/pro/status`, timeoutMs);
    if (status === 200 && data && typeof data === "object" && "active" in (data as Record<string, unknown>)) {
      return {
        app: "phosphene",
        url: baseUrl,
        legacy: true,
        pro: data as { active?: boolean; plan?: string },
      };
    }
  } catch {
    return null;
  }
  return null;
}

interface DiscoveryRecord {
  app?: string;
  url?: string;
  pid?: number;
  mtimeMs: number;
}

function readDiscoveryRecords(): DiscoveryRecord[] {
  const override = (process.env.PHOSPHENE_DISCOVERY_DIR || "").trim();
  const dir = override
    ? override.replace(/^~(?=$|\/)/, os.homedir())
    : path.join(os.homedir(), ".phosphene", "servers");

  try {
    if (!fs.existsSync(dir)) {
      return [];
    }
    const entries = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .map((name) => {
        const fullPath = path.join(dir, name);
        const stat = fs.statSync(fullPath);
        return { fullPath, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    const out: DiscoveryRecord[] = [];
    for (const entry of entries) {
      try {
        const parsed = JSON.parse(fs.readFileSync(entry.fullPath, "utf8")) as Record<string, unknown>;
        if (parsed && parsed.app === "phosphene" && typeof parsed.url === "string") {
          out.push({
            app: "phosphene",
            url: parsed.url.replace(/\/+$/, ""),
            pid: typeof parsed.pid === "number" ? parsed.pid : Number(parsed.pid),
            mtimeMs: entry.mtimeMs,
          });
        }
      } catch {
        // Ignore malformed server discovery records.
      }
    }
    return out;
  } catch {
    return [];
  }
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.trim().toLowerCase());
}

export function validateLocalStudioUrl(rawUrl: string, sourceLabel = "Custom Studio URL"): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PhospheneNotRunningError(
      `Invalid ${sourceLabel} (${trimmed}). Enter a local loopback URL such as http://127.0.0.1:8198 or clear the preference for automatic discovery.`,
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new PhospheneNotRunningError(
      `${sourceLabel} must use http:// or https:// on local loopback (127.0.0.1, localhost, or [::1]).`,
    );
  }

  if (parsed.username || parsed.password || !isLoopbackHostname(parsed.hostname)) {
    throw new PhospheneNotRunningError(
      `${sourceLabel} must point to a local loopback host (127.0.0.1, localhost, or [::1]) so prompts and media never leave your Mac.`,
    );
  }

  const normalizedPath = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
  return `${parsed.protocol}//${parsed.host}${normalizedPath}`;
}

export async function discoverStudio(): Promise<DiscoveredStudio> {
  const prefs = getExtensionPreferences();
  const rawPrefUrl = (prefs.studioUrl || "").trim();
  if (rawPrefUrl) {
    const prefUrl = validateLocalStudioUrl(rawPrefUrl, "Custom Studio URL");
    const info = await probeStudioUrl(prefUrl);
    if (!info) {
      throw new PhospheneNotRunningError(
        `No Phosphene Studio answered at your Custom Studio URL (${prefUrl}). Verify Phosphene is open or clear the Custom Studio URL preference for automatic discovery.`,
      );
    }
    return { url: prefUrl, source: "preference", info };
  }

  const rawEnvUrl = (process.env.PHOSPHENE_URL || "").trim();
  if (rawEnvUrl) {
    const envUrl = validateLocalStudioUrl(rawEnvUrl, "PHOSPHENE_URL");
    const info = await probeStudioUrl(envUrl);
    if (!info) {
      throw new PhospheneNotRunningError(`No Phosphene Studio answered at PHOSPHENE_URL (${envUrl}).`);
    }
    return { url: envUrl, source: "env", info };
  }

  const seen = new Set<string>();
  for (const rec of readDiscoveryRecords()) {
    if (!rec.url || seen.has(rec.url) || !isPidAlive(rec.pid)) {
      continue;
    }
    let localRecUrl: string;
    try {
      localRecUrl = validateLocalStudioUrl(rec.url, "Discovered Studio URL");
    } catch {
      seen.add(rec.url);
      continue;
    }
    const info = await probeStudioUrl(localRecUrl);
    if (info) {
      return { url: localRecUrl, source: "discovery", info };
    }
    seen.add(rec.url);
    seen.add(localRecUrl);
  }

  const candidatePorts: number[] = [PINOKIO_PORT, DEV_PORT];
  for (let p = MAC_APP_PORT_START; p <= MAC_APP_PORT_END; p += 1) {
    candidatePorts.push(p);
  }

  const openChecks = await Promise.all(
    candidatePorts.map(async (port) => ({
      port,
      open: await checkPortOpen(port),
    })),
  );

  for (const { port, open } of openChecks) {
    if (!open) {
      continue;
    }
    const url = `http://127.0.0.1:${port}`;
    if (seen.has(url)) {
      continue;
    }
    const info = await probeStudioUrl(url);
    if (info) {
      return { url, source: "port-scan", info };
    }
  }

  throw new PhospheneNotRunningError();
}

function isUnderStudioStorage(filePath: string): boolean {
  return (
    filePath.includes("/uploads/") ||
    filePath.includes("/panel_uploads/") ||
    filePath.includes("/outputs/") ||
    filePath.includes("/mlx_outputs/")
  );
}

async function studioRequest(
  baseUrl: string,
  method: "GET" | "POST",
  routePath: string,
  options: {
    form?: Record<string, string | number | undefined>;
    jsonBody?: Record<string, unknown>;
    rawBody?: Buffer;
    contentType?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  } = {},
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {};
  let body: NonNullable<RequestInit["body"]> | undefined;

  if (options.rawBody && options.contentType) {
    body = new Uint8Array(options.rawBody);
    headers["Content-Type"] = options.contentType;
  } else if (options.jsonBody !== undefined) {
    body = JSON.stringify(options.jsonBody);
    headers["Content-Type"] = "application/json";
  } else if (options.form !== undefined) {
    const params = new URLSearchParams();
    for (const [key, val] of Object.entries(options.form)) {
      if (val !== undefined && val !== "") {
        params.set(key, String(val));
      }
    }
    body = params.toString();
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    options.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        const doc = JSON.parse(sanitizeStatusJson(text));
        if (doc && typeof doc === "object") {
          parsed = doc as Record<string, unknown>;
        }
      } catch {
        parsed = {};
      }
    }

    if (!response.ok) {
      const errMessage =
        (typeof parsed.error === "string" && parsed.error.trim()) || `Phosphene returned HTTP ${response.status}`;
      if (response.status === 451) {
        throw new PhospheneLicenceRequiredError(errMessage, baseUrl, parsed);
      }
      throw new PhospheneApiError(errMessage, response.status, parsed);
    }

    return parsed;
  } catch (err) {
    if (err instanceof PhospheneApiError) {
      throw err;
    }
    if (options.signal?.aborted) {
      throw new PhospheneApiError("Cancelled waiting in Raycast. Any queued job continues rendering in Phosphene.");
    }
    throw new PhospheneNotRunningError(
      `Lost connection to Phosphene at ${baseUrl}. Ensure Phosphene is open and try again.`,
    );
  } finally {
    clearTimeout(timeout);
    if (options.signal) {
      options.signal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function guessImageMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      return "application/octet-stream";
  }
}

export async function uploadLocalImage(baseUrl: string, localFilePath: string): Promise<string> {
  const expanded = localFilePath.replace(/^~(?=$|\/)/, os.homedir());
  if (!fs.existsSync(expanded) || !fs.statSync(expanded).isFile()) {
    throw new PhospheneApiError(`File not found on this Mac: ${expanded}`);
  }
  if (path.isAbsolute(expanded) && isUnderStudioStorage(expanded)) {
    return expanded;
  }

  const filename = path.basename(expanded);
  const mimeType = guessImageMimeType(filename);
  const boundary = `----phospheneRaycast${Date.now().toString(16)}`;
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
    "utf8",
  );
  const fileBytes = fs.readFileSync(expanded);
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  const payload = Buffer.concat([header, fileBytes, footer]);

  const doc = await studioRequest(baseUrl, "POST", "/upload", {
    rawBody: payload,
    contentType: `multipart/form-data; boundary=${boundary}`,
    timeoutMs: 120000,
  });

  if (typeof doc.path !== "string" || !doc.path) {
    throw new PhospheneApiError(`Phosphene did not return an upload path for ${filename}.`);
  }
  return doc.path;
}

export interface QueueImageOptions {
  prompt: string;
  engine: string;
  aspect: string;
  count: number;
  size?: "standard" | "high" | "ultra";
  referenceFiles?: string[];
  draft?: boolean;
  magicPrompt?: boolean;
  seed?: number;
  label?: string;
}

export async function queueImageJob(baseUrl: string, opts: QueueImageOptions): Promise<string> {
  const form: Record<string, string | number | undefined> = {
    mode: "image",
    prompt: opts.prompt.trim(),
    n: opts.count,
    aspect: opts.aspect,
    engine_override: opts.engine,
  };

  if (opts.size) {
    form.size = opts.size;
  }
  if (opts.referenceFiles && opts.referenceFiles.length > 0) {
    const uploadedRefs: string[] = [];
    for (const refPath of opts.referenceFiles.slice(0, 4)) {
      uploadedRefs.push(await uploadLocalImage(baseUrl, refPath));
    }
    form.refs = JSON.stringify(uploadedRefs);
  }
  if (opts.draft) {
    form.ideo46_draft = "1";
  }
  if (opts.magicPrompt !== undefined) {
    form.ideo46_magic_prompt = opts.magicPrompt ? "1" : "0";
  }
  if (opts.seed !== undefined && Number.isFinite(opts.seed)) {
    form.seed = opts.seed;
  }
  if (opts.label) {
    form.preset_label = opts.label;
  }

  const doc = await studioRequest(baseUrl, "POST", "/queue/add", { form });
  const jobId = typeof doc.id === "string" ? doc.id : typeof doc.job_id === "string" ? doc.job_id : "";
  if (!jobId) {
    throw new PhospheneApiError("Phosphene accepted the image request without returning a job ID.");
  }
  return jobId;
}

export interface QueueVideoOptions {
  prompt: string;
  engine: "ltx" | "h3";
  startFramePath?: string;
  quality?: string;
  seconds?: number;
  seed?: number;
  label?: string;
}

export async function queueVideoJob(baseUrl: string, opts: QueueVideoOptions): Promise<string> {
  const form: Record<string, string | number | undefined> = {
    prompt: opts.prompt.trim(),
    engine: opts.engine,
    open_when_done: "off",
  };

  if (opts.startFramePath) {
    form.image = await uploadLocalImage(baseUrl, opts.startFramePath);
    form.mode = "i2v";
  } else {
    form.mode = "t2v";
  }

  if (opts.engine === "h3") {
    form.h3_quality = (opts.quality || "draft").trim().toLowerCase();
    form.h3_length = `${Math.round(opts.seconds || 5)}s`;
  } else {
    if (opts.quality && opts.quality !== "default") {
      form.quality = opts.quality;
    }
    if (opts.seconds && opts.seconds > 0) {
      form.duration = opts.seconds;
    }
  }

  if (opts.seed !== undefined && Number.isFinite(opts.seed)) {
    form.seed = opts.seed;
  }
  if (opts.label) {
    form.preset_label = opts.label;
  }

  const doc = await studioRequest(baseUrl, "POST", "/queue/add", { form });
  const jobId = typeof doc.id === "string" ? doc.id : "";
  if (!jobId) {
    throw new PhospheneApiError("Phosphene accepted the video request without returning a job ID.");
  }
  return jobId;
}

export interface QueueSpeechOptions {
  text: string;
  voice?: string;
  speed?: number;
  seed?: number;
}

export async function queueSpeechJob(baseUrl: string, opts: QueueSpeechOptions): Promise<string> {
  const jsonBody: Record<string, unknown> = {
    text: opts.text.trim(),
    wait: false,
  };
  if (opts.voice && opts.voice.trim()) {
    jsonBody.voice = opts.voice.trim();
  }
  if (opts.speed !== undefined && Number.isFinite(opts.speed)) {
    jsonBody.speed = opts.speed;
  }
  if (opts.seed !== undefined && Number.isFinite(opts.seed)) {
    jsonBody.seed = opts.seed;
  }

  const doc = await studioRequest(baseUrl, "POST", "/speech/generate", {
    jsonBody,
  });
  const jobId = typeof doc.job_id === "string" ? doc.job_id : typeof doc.id === "string" ? doc.id : "";
  if (!jobId) {
    throw new PhospheneApiError("Phosphene accepted the speech request without returning a job ID.");
  }
  return jobId;
}

export interface QueueMusicOptions {
  musicEngine: "ace_music" | "yue2";
  style: string;
  lyrics?: string;
  instrumental: boolean;
  seconds?: number;
  quality?: "standard" | "best";
  title?: string;
  seed?: number;
}

export async function queueMusicJob(baseUrl: string, opts: QueueMusicOptions): Promise<string> {
  const cleanLyrics = opts.instrumental ? "" : (opts.lyrics || "").trim();
  const isInstrumental = opts.instrumental || cleanLyrics.length === 0;

  const form: Record<string, string | number | undefined> = {
    mode: "music",
    engine: "music",
    music_engine: opts.musicEngine,
    music_style: opts.style.trim(),
    music_lyrics: cleanLyrics,
    music_instrumental: isInstrumental ? "on" : "off",
  };

  if (opts.musicEngine === "ace_music" && opts.quality) {
    form.music_quality = opts.quality;
  }
  if (opts.seconds && opts.seconds > 0) {
    form.music_max_seconds = opts.seconds;
  }
  if (opts.title && opts.title.trim()) {
    form.music_title = opts.title.trim();
  }
  if (opts.seed !== undefined && Number.isFinite(opts.seed)) {
    form.music_seed = opts.seed;
  }

  const doc = await studioRequest(baseUrl, "POST", "/queue/add", { form });
  const jobId = typeof doc.id === "string" ? doc.id : "";
  if (!jobId) {
    throw new PhospheneApiError("Phosphene accepted the music request without returning a job ID.");
  }
  return jobId;
}

export async function listStudioJobs(existingStudio?: DiscoveredStudio): Promise<PhospheneJobsSnapshot> {
  const studio = existingStudio ?? (await discoverStudio());
  const statusDoc = await studioRequest(studio.url, "GET", "/status", {
    timeoutMs: 8000,
  });

  const normalizeRow = (raw: unknown, group: "running" | "queued" | "history"): PhospheneJobRow | null => {
    if (!raw || typeof raw !== "object") {
      return null;
    }
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id) {
      return null;
    }
    const defaultStatus = group === "running" ? "running" : group === "queued" ? "queued" : "done";
    return {
      ...(r as unknown as PhospheneJobRow),
      id: r.id,
      group,
      status: typeof r.status === "string" && r.status ? r.status : defaultStatus,
    };
  };

  const running: PhospheneJobRow[] = [];
  if (statusDoc.current) {
    const cur = normalizeRow(statusDoc.current, "running");
    if (cur) {
      cur.status = cur.status || "running";
      running.push(cur);
    }
  }

  const queued = Array.isArray(statusDoc.queue)
    ? statusDoc.queue.map((item) => normalizeRow(item, "queued")).filter((x): x is PhospheneJobRow => x !== null)
    : [];

  const history = Array.isArray(statusDoc.history)
    ? statusDoc.history.map((item) => normalizeRow(item, "history")).filter((x): x is PhospheneJobRow => x !== null)
    : [];

  return {
    studio,
    running,
    queued,
    history,
    paused: Boolean(statusDoc.paused),
  };
}

export async function stopStudioJob(baseUrl: string, jobId?: string): Promise<void> {
  const query = jobId ? `?id=${encodeURIComponent(jobId)}` : "";
  await studioRequest(baseUrl, "POST", `/stop${query}`, { form: {} });
}

export function extractJobOutputFiles(row: PhospheneJobRow): string[] {
  const collected: string[] = [];
  const pushItem = (val: unknown) => {
    if (typeof val === "string" && val.trim()) {
      collected.push(val.trim());
    } else if (Array.isArray(val)) {
      for (const entry of val) {
        if (typeof entry === "string" && entry.trim()) {
          collected.push(entry.trim());
        } else if (entry && typeof entry === "object" && typeof (entry as { path?: unknown }).path === "string") {
          const p = ((entry as { path: string }).path || "").trim();
          if (p) {
            collected.push(p);
          }
        }
      }
    }
  };

  pushItem(row.output_path);
  pushItem(row.output_paths);
  pushItem(row.outputs);
  pushItem(row.paths);
  pushItem(row.params?.candidate_paths);

  return Array.from(new Set(collected));
}

function allocateUniqueFilePath(destDir: string, rawFilename: string): string {
  const safeBase = path.basename(rawFilename) || `phosphene-output-${Date.now()}`;
  const ext = path.extname(safeBase);
  const stem = ext ? safeBase.slice(0, -ext.length) : safeBase;
  let candidate = path.join(destDir, safeBase);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(destDir, `${stem}-${counter}${ext}`);
    counter += 1;
  }
  return candidate;
}

function writeUniqueCopy(src: string, destDir: string, rawFilename: string): string {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const target = allocateUniqueFilePath(destDir, rawFilename);
    try {
      fs.copyFileSync(src, target, fs.constants.COPYFILE_EXCL);
      return target;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "EEXIST") {
        continue;
      }
      throw err;
    }
  }
  throw new PhospheneApiError(`Could not allocate a unique export filename for ${path.basename(rawFilename)}.`);
}

function writeUniqueBuffer(buf: Buffer, destDir: string, rawFilename: string): string {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const target = allocateUniqueFilePath(destDir, rawFilename);
    try {
      fs.writeFileSync(target, buf, { flag: "wx" });
      return target;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "EEXIST") {
        continue;
      }
      throw err;
    }
  }
  throw new PhospheneApiError(`Could not allocate a unique export filename for ${path.basename(rawFilename)}.`);
}

export async function materializeOutputs(baseUrl: string, files: string[], exportDir?: string): Promise<string[]> {
  if (files.length === 0) {
    return [];
  }
  const cleanExportDir = (exportDir || "").trim().replace(/^~(?=$|\/)/, os.homedir());
  if (cleanExportDir) {
    fs.mkdirSync(cleanExportDir, { recursive: true });
  }

  const resolved: string[] = [];
  for (const src of files) {
    const srcExists = fs.existsSync(src) && fs.statSync(src).isFile();
    if (!cleanExportDir && srcExists) {
      resolved.push(src);
      continue;
    }

    const destDir = cleanExportDir || path.join(os.tmpdir(), "phosphene-raycast");
    fs.mkdirSync(destDir, { recursive: true });

    if (srcExists) {
      const directTarget = path.join(destDir, path.basename(src));
      if (path.resolve(src) === path.resolve(directTarget)) {
        resolved.push(directTarget);
        continue;
      }
      resolved.push(writeUniqueCopy(src, destDir, path.basename(src)));
    } else {
      const res = await fetch(`${baseUrl}/file?path=${encodeURIComponent(src)}`);
      if (!res.ok) {
        throw new PhospheneApiError(`Could not fetch rendered file ${path.basename(src)} from Phosphene.`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      resolved.push(writeUniqueBuffer(buf, destDir, path.basename(src)));
    }
  }
  return resolved;
}

function delayWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new PhospheneApiError("Stopped waiting in Raycast. Your render continues running in Phosphene."));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(new PhospheneApiError("Stopped waiting in Raycast. Your render continues running in Phosphene."));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function waitForJobCompletion(
  studio: DiscoveredStudio,
  jobId: string,
  options: {
    pollIntervalMs?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onProgress?: (label: string, row: PhospheneJobRow) => void;
  } = {},
): Promise<{ row: PhospheneJobRow; files: string[] }> {
  const pollMs = options.pollIntervalMs ?? 3000;
  const deadline = Date.now() + (options.timeoutMs ?? 30 * 60 * 1000);
  let lastProgress = "";

  while (true) {
    if (options.signal?.aborted) {
      throw new PhospheneApiError("Stopped waiting in Raycast. Your render continues running in Phosphene.");
    }

    const snapshot = await listStudioJobs(studio);
    const allRows = [...snapshot.running, ...snapshot.queued, ...snapshot.history];
    const row = allRows.find((item) => item.id === jobId);

    if (!row) {
      throw new PhospheneApiError(`Phosphene no longer lists job ${jobId}.`);
    }

    const status = row.status || "queued";
    if (TERMINAL_JOB_STATES.has(status)) {
      if (status !== "done") {
        throw new PhospheneApiError(row.error || `Render ${jobId} ended with status: ${status}`);
      }
      const prefs = getExtensionPreferences();
      const rawFiles = extractJobOutputFiles(row);
      const files = await materializeOutputs(studio.url, rawFiles, prefs.exportDirectory);
      return { row, files };
    }

    if (options.onProgress) {
      const pct = row.progress?.pct !== undefined ? `${Math.round(row.progress.pct)}%` : "";
      const phase = row.progress?.phase_label || "";
      const summary = [status, pct, phase].filter(Boolean).join(" · ");
      if (summary !== lastProgress) {
        lastProgress = summary;
        options.onProgress(summary, row);
      }
    }

    if (Date.now() > deadline) {
      throw new PhospheneApiError(`Job ${jobId} is still ${status}. Monitor its progress in Render Jobs.`);
    }

    await delayWithSignal(pollMs, options.signal);
  }
}

export function describeJobKind(row: PhospheneJobRow): string {
  const mode = (row.params?.mode || "").toLowerCase();
  const engine = (row.params?.engine || "").toLowerCase();
  const override = (row.params?.engine_override || "").toLowerCase();
  const musicEngine = (row.params?.music_engine || "").toLowerCase();

  if (mode === "image") {
    if (override.startsWith("ideogram46")) return "Ideogram 4.6";
    if (override.startsWith("ming_")) return "Ming-Image 0.2 RGBA";
    if (override.startsWith("ph3image")) return "P-H3-Image";
    if (override.includes("flux3")) return "FLUX 3 Klein";
    if (override.includes("flux2")) return "FLUX.2 [klein]";
    return "Image";
  }
  if (mode === "music" || engine === "music") {
    return musicEngine === "ace_music" ? "ACE Music V1.5" : "YuE2 Music";
  }
  if (mode === "speech" || engine === "speech") {
    return "Qwen3-TTS Speech";
  }
  if (engine === "h3") {
    return mode === "i2v" ? "Hailuo H3 (Image to Video)" : "Hailuo H3 Video";
  }
  return mode === "i2v" ? "LTX-2.5 (Image to Video)" : "LTX-2.5 Video";
}

export function describeJobTitle(row: PhospheneJobRow): string {
  const raw =
    row.params?.music_title ||
    row.params?.prompt ||
    row.params?.text ||
    row.params?.music_style ||
    row.params?.preset_label ||
    row.params?.label ||
    row.id;
  const singleLine = String(raw).replace(/\s+/g, " ").trim();
  return singleLine.length > 76 ? `${singleLine.slice(0, 73)}...` : singleLine;
}
