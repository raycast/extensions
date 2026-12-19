// Pure helpers (no Raycast imports) so `npm test` can run them under plain Node.
// API contract: docs/api.md.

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
  const [field, value] = filter.split(":", 2);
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

/** The share's SMB URL without any user:password, for messages. */
export function displayUrl(smbUrl: string): string {
  return smbUrl.replace(/^(smb:\/\/)[^@/]*@/, "$1");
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

export function setupMarkdown(issue: SetupIssue): string {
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
    "3. Come back here and **Check Connection** (⌘R).",
    "",
    "Playing a file mounts its SMB share with the credentials saved in your Keychain, so connect",
    "to each share once in Finder (⌘K) and tick *Remember this password in my keychain*.",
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

/**
 * "nas", "NAS.local", "nas._smb._tcp.local" and "nas.lan" are the same machine. A share URL on
 * localhost (the server runs in Docker on this Mac) matches a mount of that share from any host.
 */
function sameHost(mounted: string, wanted: string): boolean {
  const label = (h: string) => h.toLowerCase().split(".")[0];
  return (
    LOCAL_HOSTS.has(wanted.toLowerCase()) ||
    mounted.toLowerCase() === wanted.toLowerCase() ||
    label(mounted) === label(wanted)
  );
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

/** Where a file of a source (whose share is `smbUrl`) is on this Mac, if that share is mounted. */
export function localPathFor(mounts: SmbMount[], smbUrl: string, relPath: string): string | null {
  const url = splitSmbUrl(smbUrl);
  if (!url) return null;
  const mount = mounts.find((m) => sameHost(m.host, url.host) && m.share.toLowerCase() === url.share.toLowerCase());
  return mount ? `${mount.mountPoint}${url.subPath}/${relPath}` : null;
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
