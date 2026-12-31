// Pure helpers (no Raycast imports) so the tests in ../raycast-dev can run them under plain Node.
// API contract: docs/api.md.

import { posix } from "node:path";

export interface Hit {
  id: string;
  source: string;
  name: string;
  relPath: string;
  kind: "video" | "document" | "other";
  sizeBytes: number;
  mtime: number;
  hasAss: boolean;
  smbUrl: string | null;
  mountPath: string | null;
}

export interface SearchResponse {
  query: string;
  estimatedTotalHits: number;
  hits: Hit[];
}

export interface Source {
  name: string;
  smbUrl: string | null;
  mountRoot: string | null;
}

export const ALL_SOURCES = "";
export const SEARCH_LIMIT = 50;

export function apiBase(apiUrl: string): string {
  return apiUrl.trim().replace(/\/+$/, "");
}

/** Dropdown value: ALL_SOURCES, "kind:<video|document>" or "source:<name>". */
export function searchUrl(apiUrl: string, q: string, filter: string): string {
  const params = new URLSearchParams({ q: q.trim(), limit: String(SEARCH_LIMIT) });
  const colon = filter.indexOf(":");
  const field = filter.slice(0, colon);
  const value = colon < 0 ? "" : filter.slice(colon + 1); // source names can contain ":"
  if ((field === "kind" || field === "source") && value) params.set(field, value);
  return `${apiBase(apiUrl)}/api/v1/search?${params}`;
}

/** "EPUB", "MKV"; "" when there is no extension. */
export function fileType(relPath: string): string {
  const name = relPath.slice(relPath.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : "";
}

/** Why the API Token preference can't be sent as a header, or null if it can. */
export function tokenProblem(token: string): string | null {
  const t = token.trim();
  if (!t) return "The API Token preference is empty.";
  // Header values must be ASCII; SMB_FINDER_API_TOKEN is base64. Anything else means a wrong paste.
  if (!/^[\x21-\x7e]+$/.test(t)) {
    return "The API Token preference isn't the token (it contains spaces or non-ASCII characters): paste SMB_FINDER_API_TOKEN from the server's deploy/.env again.";
  }
  return null;
}

export function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token.trim()}`, Accept: "application/json" };
}

/** Turn a non-2xx API reply into a message that says what to fix. */
export function apiErrorMessage(status: number, body: unknown): string {
  const message =
    typeof body === "object" && body !== null && "error" in body
      ? String((body as { error?: { message?: unknown } }).error?.message ?? "")
      : "";
  if (status === 401) return "The server rejected the API Token: copy SMB_FINDER_API_TOKEN from the server again.";
  return message ? `${message} (HTTP ${status})` : `HTTP ${status} from the smb-finder API`;
}

export function networkErrorMessage(apiUrl: string, error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  return `Can't reach the smb-finder API at ${apiBase(apiUrl)}: check the API URL preference (${reason}).`;
}

export function parentDir(relPath: string): string {
  const i = relPath.lastIndexOf("/");
  return i < 0 ? "" : relPath.slice(0, i);
}

export function formatSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return unit === 0 ? `${value} B` : `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

/** An AppleScript string literal. */
export function appleScriptString(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** The share's SMB URL without any user:password, for messages and the clipboard. */
export function displayUrl(smbUrl: string): string {
  return redactCredentials(smbUrl);
}

/** Text (e.g. a failed command's error, which repeats its arguments) with every URL's user:password removed. */
export function redactCredentials(text: string): string {
  return text.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^@/\s"']*@/gi, "$1");
}

// --- API replies ---------------------------------------------------------------

const isString = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStringOrNull = (v: unknown): v is string | null => v === null || isString(v);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arrayOf =
  <T>(check: (v: unknown) => v is T) =>
  (v: unknown): v is T[] =>
    Array.isArray(v) && v.every(check);

export function isHit(v: unknown): v is Hit {
  return (
    isObject(v) &&
    isString(v.id) &&
    isString(v.source) &&
    isString(v.name) &&
    isString(v.relPath) &&
    isString(v.kind) &&
    isNumber(v.sizeBytes) &&
    isNumber(v.mtime) &&
    typeof v.hasAss === "boolean" &&
    isStringOrNull(v.smbUrl) &&
    isStringOrNull(v.mountPath)
  );
}

export function isSearchResponse(v: unknown): v is SearchResponse {
  return isObject(v) && isNumber(v.estimatedTotalHits) && arrayOf(isHit)(v.hits);
}

export function isSource(v: unknown): v is Source {
  return isObject(v) && isString(v.name) && isStringOrNull(v.smbUrl) && isStringOrNull(v.mountRoot);
}

export function isSourcesResponse(v: unknown): v is { sources: Source[] } {
  return isObject(v) && arrayOf(isSource)(v.sources);
}

export function isExclusion(v: unknown): v is Exclusion {
  return isObject(v) && isNumber(v.id) && isString(v.source) && isString(v.path) && isNumber(v.created);
}

export function isSuggestion(v: unknown): v is Suggestion {
  return isObject(v) && isString(v.source) && isString(v.path) && isNumber(v.documents) && isNumber(v.codeShare);
}

export function isExclusionsResponse(v: unknown): v is { exclusions: Exclusion[]; suggestions: Suggestion[] } {
  return isObject(v) && arrayOf(isExclusion)(v.exclusions) && arrayOf(isSuggestion)(v.suggestions);
}

export function isExclusionResponse(v: unknown): v is { exclusion: Exclusion } {
  return isObject(v) && isExclusion(v.exclusion);
}

/** For replies whose body isn't used. */
export function isAnyReply(v: unknown): v is unknown {
  return v !== undefined;
}

/** `url`: the request's URL, without its query. */
export function badReplyMessage(url: string, status: number, isJson: boolean): string {
  const where = url.split("?")[0];
  return isJson
    ? `Unexpected reply from ${where} (HTTP ${status}): update the smb-finder server or this extension so their versions match.`
    : `${where} didn't answer with JSON (HTTP ${status}): check that the API URL preference points at the smb-finder server.`;
}

// --- setup -------------------------------------------------------------------

export interface SetupIssue {
  title: string;
  detail: string;
}

/** Problems visible without asking the server: missing or malformed preferences. */
export function preferencesIssue(apiUrl: string, apiToken: string): SetupIssue | null {
  const url = apiUrl.trim();
  if (!url && !apiToken.trim()) {
    return { title: "Not connected yet", detail: "Enter your server's API URL and API Token in the preferences." };
  }
  if (!url) return { title: "API URL is empty", detail: "Enter your server's address, e.g. `http://nas.local:8787`." };
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (!parsed || !["http:", "https:"].includes(parsed.protocol)) {
    return {
      title: "API URL isn't a web address",
      detail: `\`${url}\` should look like \`http://nas.local:8787\` (http:// or https://, then host and port).`,
    };
  }
  const token = tokenProblem(apiToken);
  return token ? { title: "API Token needs fixing", detail: token } : null;
}

/** `canRetry`: the screen offers Check Connection (⌘R); otherwise Raycast reruns the command once preferences change. */
export function setupMarkdown(issue: SetupIssue, canRetry: boolean): string {
  return [
    "# Connect SMB Finder to your server",
    "",
    `> **${issue.title}**`,
    `> ${issue.detail}`,
    "",
    "SMB Finder searches an index kept by a small **smb-finder server**: a Docker Compose setup on your",
    "NAS, a home server, or this Mac (Docker Desktop or OrbStack), with your folders mounted read-only.",
    "Searches never touch your disks. Setup takes about ten minutes: **[find.ahtang.com](https://find.ahtang.com)**.",
    "",
    "1. Start the server and copy its API token from the log: `docker logs smb-finder`.",
    "2. **Open Extension Preferences** (↵) and fill in:",
    "   - **API URL**: `http://<your server>:8787`, e.g. `http://nas.local:8787`",
    "   - **API Token**: the token from step 1",
    canRetry
      ? "3. Come back here and **Check Connection** (⌘R)."
      : "3. Open this command again: it connects as soon as both preferences are filled in correctly.",
    "",
    "Playing a file mounts its SMB share with the login macOS saved for it, so connect to each",
    "share once in Finder (⌘K) and let macOS remember the password.",
  ].join("\n");
}

// --- SMB mounts ----------------------------------------------------------------

export interface SmbMount {
  host: string;
  share: string;
  mountPoint: string;
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Parse `mount` output, e.g. "//user@nas._smb._tcp.local/video on /Volumes/video (smbfs, nodev, ...)". */
export function parseSmbMounts(output: string): SmbMount[] {
  const mounts: SmbMount[] = [];
  for (const line of output.split("\n")) {
    const m = /^\/\/(?:[^@\s/]*@)?([^/\s]+)\/(.+?) on (\/.*) \(smbfs[,)]/.exec(line);
    if (m) mounts.push({ host: decode(m[1]), share: decode(m[2]), mountPoint: m[3] });
  }
  return mounts;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Lowercase, without a trailing dot or the local-network suffixes macOS and routers add. */
function normalizeHost(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (/^[\d.]+$/.test(h) || h.includes(":")) return h; // IP addresses compare exactly
  return h.replace(/\._smb\._tcp\.local$/, "").replace(/\.(local|lan)$/, "");
}

/**
 * "nas", "NAS.local", "nas._smb._tcp.local" and "nas.lan" are the same machine; "nas.example.com"
 * isn't, and IP addresses match only themselves. A share URL on localhost (the server runs in
 * Docker on this Mac) matches a mount of that share from any host.
 */
export function sameHost(mounted: string, wanted: string): boolean {
  return LOCAL_HOSTS.has(wanted.toLowerCase()) || normalizeHost(mounted) === normalizeHost(wanted);
}

/** `root` + the relative `parts`, normalized; throws if the result leaves `root` (e.g. a relPath with ".."). */
export function joinInside(root: string, ...parts: string[]): string {
  const base = posix.normalize(root).replace(/(.)\/+$/, "$1");
  const full = posix.join(base, ...parts).replace(/(.)\/+$/, "$1");
  if (full !== base && !full.startsWith(base === "/" ? "/" : `${base}/`)) {
    throw new Error(`Refusing to open ${parts.filter(Boolean).join("/")}: it points outside ${base}`);
  }
  return full;
}

/** A source's share URL: the server's, else smb://<the API's host>/<source name> (zero-config servers). */
export function shareUrl(sourceName: string, source: Source | undefined, apiUrl: string): string | null {
  if (source?.smbUrl) return source.smbUrl;
  try {
    return `smb://${new URL(apiBase(apiUrl)).hostname}/${encodeURIComponent(sourceName)}`;
  } catch {
    return null;
  }
}

/** A file's smb:// URL under a share URL ("smb://nas/video" + "TV/a b.mkv"). */
export function fileSmbUrl(share: string, relPath: string): string {
  return `${share.replace(/\/+$/, "")}/${relPath.split("/").map(encodeURIComponent).join("/")}`;
}

export function splitSmbUrl(smbUrl: string): { host: string; share: string; subPath: string } | null {
  const m = /^smb:\/\/(?:[^@/]*@)?([^/]+)\/([^/]+)(\/.*)?$/i.exec(smbUrl.replace(/\/+$/, ""));
  if (!m) return null;
  const subPath = (m[3] ?? "").split("/").map(decode).join("/");
  return { host: decode(m[1]), share: decode(m[2]), subPath };
}

/**
 * Where a file of a source (whose share is `smbUrl`) is on this Mac, if that share is mounted.
 * Throws if the URL's folder or `relPath` would lead outside the share.
 */
export function localPathFor(mounts: SmbMount[], smbUrl: string, relPath: string): string | null {
  const url = splitSmbUrl(smbUrl);
  if (!url) return null;
  const mount = mounts.find((m) => sameHost(m.host, url.host) && m.share.toLowerCase() === url.share.toLowerCase());
  if (!mount) return null;
  return joinInside(joinInside(mount.mountPoint, url.subPath), relPath);
}

// --- exclusions ----------------------------------------------------------------

export interface Exclusion {
  id: number;
  source: string;
  path: string;
  created: number;
}

export interface Suggestion {
  source: string;
  path: string;
  documents: number;
  codeShare: number;
}

/** What "Don't Index…" offers for a hit: the file, then each folder above it, nearest first. */
export function excludeTargets(relPath: string): { title: string; path: string }[] {
  const parts = relPath.split("/");
  const targets = [{ title: "This File", path: relPath }];
  for (let i = parts.length - 1; i >= 1; i--) {
    const path = parts.slice(0, i).join("/");
    targets.push({ title: `${parts[i - 1]}/`, path });
  }
  return targets;
}
