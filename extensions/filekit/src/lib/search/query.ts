import { open, stat } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { listArchive } from "../archive/archive";
import { archiveKind } from "../archive/tar";
import { FileKitError } from "../errors";
import { extensionOf } from "../filesystem/names";
import { hashFile } from "../filesystem/stat";
import { type FileKind, KIND_ORDER, kindOf } from "../kinds";
import { KIND_TYPES } from "../macos/spotlight";
import { readTags } from "../macos/tags";
import { pdfText } from "../pdf/kit";
import { mapLimit } from "../scan/limit";
import { LinkTracker, walk, type WalkStats } from "../scan/walk";
import { runFile } from "../shell/run";
import { hasDangerousKey, isRecord } from "../storage/versioned";

/**
 * Advanced search: a list of conditions matched all-or-any across one or more folders. It runs through
 * Spotlight when every condition can be expressed there (fast, indexed), and otherwise scans the folders.
 * Either way, results are checked against the same conditions, so both paths agree.
 */
export type Condition =
  | { field: "name"; op: "contains" | "is" | "starts" | "ends" | "regex"; value: string }
  | { field: "extension"; values: string[] }
  | { field: "kind"; values: FileKind[] }
  | { field: "size"; op: "gt" | "lt"; bytes: number }
  | { field: "modified" | "created"; op: "within" | "older"; days: number }
  | { field: "content"; op: "contains" | "regex"; value: string }
  | { field: "tag"; value: string }
  | { field: "path"; op: "contains" | "excludes"; value: string }
  | { field: "checksum"; value: string }
  | { field: "archive-entry"; value: string };

export interface AdvancedQuery {
  folders: string[];
  match: "all" | "any";
  conditions: Condition[];
  includeHidden?: boolean;
  includeFolders?: boolean;
}

export interface SearchHit {
  path: string;
  size: number;
  mtimeMs: number;
  isDir: boolean;
  /** For archive and content matches: what matched inside. */
  detail?: string;
}

export interface SearchResult {
  hits: SearchHit[];
  engine: "spotlight" | "scan";
  totalBytes: number;
  truncated: boolean;
}

const DAY = 86_400_000;
export const CONTENT_LIMIT_BYTES = 5 * 1024 * 1024;

const clean = (v: string) => v.replace(/["\\*]/g, "");

/** True for conditions Spotlight can answer by itself. */
function spotlightable(c: Condition): boolean {
  if (c.field === "name") return c.op !== "regex";
  if (c.field === "content") return c.op === "contains";
  return ["extension", "kind", "size", "modified", "created", "tag"].includes(c.field);
}

function spotlightPart(c: Condition): string {
  switch (c.field) {
    case "name": {
      const v = clean(c.value);
      const pattern = { contains: `*${v}*`, is: v, starts: `${v}*`, ends: `*${v}`, regex: v }[c.op];
      return `kMDItemFSName == "${pattern}"cd`;
    }
    case "extension":
      return `(${c.values.map((e) => `kMDItemFSName == "*.${e.replace(/[^a-z0-9]/gi, "")}"c`).join(" || ")})`;
    case "kind":
      return `(${c.values.map((k) => `kMDItemContentTypeTree == "${KIND_TYPES[k] ?? "public.data"}"`).join(" || ")})`;
    case "size":
      return `kMDItemFSSize ${c.op === "gt" ? ">" : "<"} ${Math.floor(c.bytes)}`;
    case "modified":
    case "created": {
      const attr = c.field === "modified" ? "kMDItemFSContentChangeDate" : "kMDItemFSCreationDate";
      return `${attr} ${c.op === "within" ? ">=" : "<"} $time.today(-${Math.floor(c.days)})`;
    }
    case "content":
      return `kMDItemTextContent == "*${clean(c.value)}*"cd`;
    case "tag":
      return `kMDItemUserTags == "${clean(c.value)}"c`;
    default:
      return "";
  }
}

/** The mdfind query for this search, or undefined when some condition needs a scan. */
export function toSpotlightQuery(q: AdvancedQuery): string | undefined {
  if (q.conditions.length === 0 || !q.conditions.every(spotlightable)) return undefined;
  return q.conditions.map(spotlightPart).join(q.match === "all" ? " && " : " || ");
}

export function describeCondition(c: Condition): string {
  switch (c.field) {
    case "name":
      return `name ${c.op === "regex" ? "matches" : c.op === "is" ? "is" : c.op === "starts" ? "starts with" : c.op === "ends" ? "ends with" : "contains"} “${c.value}”`;
    case "extension":
      return `extension is ${c.values.join(", ")}`;
    case "kind":
      return `kind is ${c.values.join(", ")}`;
    case "size":
      return `size ${c.op === "gt" ? ">" : "<"} ${formatSize(c.bytes)}`;
    case "modified":
    case "created":
      return `${c.field} ${c.op === "within" ? "within" : "more than"} ${c.days} days${c.op === "older" ? " ago" : ""}`;
    case "content":
      return `contains ${c.op === "regex" ? "pattern " : ""}“${c.value}”`;
    case "tag":
      return `tagged ${c.value}`;
    case "path":
      return `path ${c.op === "contains" ? "contains" : "doesn't contain"} “${c.value}”`;
    case "checksum":
      return `checksum ${c.value.slice(0, 12)}…`;
    case "archive-entry":
      return `archive contains “${c.value}”`;
  }
}

export function describeQuery(q: AdvancedQuery): string {
  return q.conditions.map(describeCondition).join(q.match === "all" ? " and " : " or ") || "everything";
}

function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${+(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${+(bytes / 1e6).toFixed(1)} MB`;
  if (bytes >= 1e3) return `${+(bytes / 1e3).toFixed(1)} KB`;
  return `${bytes} B`;
}

const regexCache = new Map<string, RegExp>();
function regex(pattern: string): RegExp {
  let r = regexCache.get(pattern);
  if (!r) {
    try {
      r = new RegExp(pattern, "i");
    } catch {
      throw new FileKitError("not-supported", `“${pattern}” isn't a valid pattern`);
    }
    regexCache.set(pattern, r);
  }
  return r;
}

async function readTextSample(path: string, size: number): Promise<string | undefined> {
  if (size > CONTENT_LIMIT_BYTES) return undefined;
  const handle = await open(path, "r").catch(() => undefined);
  if (!handle) return undefined;
  try {
    const buf = Buffer.alloc(Math.min(size, CONTENT_LIMIT_BYTES));
    await handle.read(buf, 0, buf.length, 0);
    if (buf.subarray(0, 8192).includes(0)) return undefined;
    return buf.toString("utf8");
  } finally {
    await handle.close();
  }
}

interface Candidate {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  mtimeMs: number;
  birthtimeMs: number;
}

/** Evaluates one condition. Returns false, true, or a string describing what matched inside. */
async function check(c: Condition, f: Candidate, now: number, signal?: AbortSignal): Promise<boolean | string> {
  switch (c.field) {
    case "name": {
      const n = f.name.normalize("NFC").toLowerCase();
      const v = c.value.normalize("NFC").toLowerCase();
      if (c.op === "regex") return regex(c.value).test(f.name);
      return c.op === "is"
        ? n === v
        : c.op === "starts"
          ? n.startsWith(v)
          : c.op === "ends"
            ? n.endsWith(v)
            : n.includes(v);
    }
    case "extension":
      return c.values.includes(extensionOf(f.name));
    case "kind":
      return c.values.includes(kindOf(f.name));
    case "size":
      return !f.isDir && (c.op === "gt" ? f.size > c.bytes : f.size < c.bytes);
    case "modified":
    case "created": {
      const t = c.field === "modified" ? f.mtimeMs : f.birthtimeMs;
      return c.op === "within" ? t >= now - c.days * DAY : t < now - c.days * DAY;
    }
    case "path": {
      const has = f.path.toLowerCase().includes(c.value.toLowerCase());
      return c.op === "contains" ? has : !has;
    }
    case "tag": {
      const tags = (await readTags([f.path]).catch(() => ({}) as Record<string, string[]>))[f.path] ?? [];
      return tags.some((t) => t.toLowerCase() === c.value.toLowerCase());
    }
    case "checksum": {
      if (f.isDir) return false;
      const want = c.value.trim().toLowerCase();
      const algorithm =
        want.length === 32 ? "md5" : want.length === 40 ? "sha1" : want.length === 128 ? "sha512" : "sha256";
      return (await hashFile(f.path, algorithm, signal).catch(() => "")) === want;
    }
    case "archive-entry": {
      if (f.isDir || !archiveKind(f.name)) return false;
      const entries = await listArchive(f.path, { signal }).catch(() => []);
      const v = c.value.toLowerCase();
      const hit = entries.find((e) => e.name.toLowerCase().includes(v));
      return hit ? hit.name : false;
    }
    case "content": {
      if (f.isDir) return false;
      let text: string | undefined;
      if (extensionOf(f.name) === "pdf") {
        text = (await pdfText(f.path, { signal }).catch(() => [] as string[])).join("\n");
      } else {
        text = await readTextSample(f.path, f.size);
      }
      if (!text) return false;
      const m = c.op === "regex" ? regex(c.value).exec(text) : null;
      const at = c.op === "regex" ? (m ? m.index : -1) : text.toLowerCase().indexOf(c.value.toLowerCase());
      if (at < 0) return false;
      const line = text.slice(
        text.lastIndexOf("\n", at) + 1,
        text.indexOf("\n", at) === -1 ? undefined : text.indexOf("\n", at),
      );
      return line.trim().slice(0, 120) || true;
    }
  }
}

/** Cheap conditions first, so expensive ones (content, checksum, archives) run on fewer files. */
const COST: Record<Condition["field"], number> = {
  name: 0,
  extension: 0,
  kind: 0,
  size: 0,
  modified: 0,
  created: 0,
  path: 0,
  tag: 1,
  "archive-entry": 2,
  content: 3,
  checksum: 4,
};

export async function matches(
  q: AdvancedQuery,
  f: Candidate,
  now = Date.now(),
  signal?: AbortSignal,
): Promise<{ ok: boolean; detail?: string }> {
  if (f.isDir && !q.includeFolders) return { ok: false };
  const ordered = [...q.conditions].sort((a, b) => COST[a.field] - COST[b.field]);
  let detail: string | undefined;
  for (const c of ordered) {
    const r = await check(c, f, now, signal);
    if (typeof r === "string") detail ??= r;
    const ok = r !== false;
    if (q.match === "all" && !ok) return { ok: false };
    if (q.match === "any" && ok) return { ok: true, detail };
  }
  return { ok: q.match === "all" || q.conditions.length === 0, detail };
}

export function validateQuery(q: AdvancedQuery): string | undefined {
  if (q.folders.length === 0) return "Choose at least one folder";
  if (q.conditions.length === 0) return "Add at least one condition";
  for (const c of q.conditions) {
    if ((c.field === "name" || c.field === "content") && c.op === "regex") {
      try {
        new RegExp(c.value);
      } catch {
        return `“${c.value}” isn't a valid pattern`;
      }
    }
    if (c.field === "checksum" && !/^[a-f0-9]{32,128}$/i.test(c.value.trim()))
      return "That doesn't look like a checksum";
  }
  return undefined;
}

export interface SearchOptions {
  limit?: number;
  signal?: AbortSignal;
  onProgress?: (count: number) => void;
  /** Force a scan even when Spotlight could answer (tests, and folders Spotlight doesn't index). */
  forceScan?: boolean;
}

async function spotlightCandidates(q: AdvancedQuery, query: string, signal?: AbortSignal): Promise<Candidate[]> {
  const paths = new Set<string>();
  for (const folder of q.folders) {
    const { stdout } = await runFile("/usr/bin/mdfind", ["-onlyin", folder, query], {
      timeoutMs: 30_000,
      signal,
      maxBuffer: 64 * 1024 * 1024,
    });
    for (const p of stdout.split("\n")) if (p.startsWith("/")) paths.add(p);
  }
  const out: Candidate[] = [];
  await mapLimit([...paths], 8, async (p) => {
    if (!q.includeHidden && p.split("/").some((s) => s.startsWith("."))) return;
    const info = await stat(p).catch(() => undefined);
    if (info)
      out.push({
        path: p,
        name: basename(p),
        isDir: info.isDirectory(),
        size: info.size,
        mtimeMs: info.mtimeMs,
        birthtimeMs: info.birthtimeMs,
      });
  });
  return out;
}

/** Runs an advanced search. Results are sorted by most recently modified. */
export async function runAdvancedSearch(q: AdvancedQuery, options: SearchOptions = {}): Promise<SearchResult> {
  const problem = validateQuery(q);
  if (problem) throw new FileKitError("not-supported", problem);
  const limit = options.limit ?? 2000;
  const now = Date.now();
  const spotlight = options.forceScan ? undefined : toSpotlightQuery(q);
  const hits: SearchHit[] = [];
  let truncated = false;
  const consider = async (f: Candidate) => {
    const r = await matches(q, f, now, options.signal);
    if (r.ok) hits.push({ path: f.path, size: f.size, mtimeMs: f.mtimeMs, isDir: f.isDir, detail: r.detail });
  };
  let engine: SearchResult["engine"] = "scan";
  if (spotlight) {
    const candidates = await spotlightCandidates(q, spotlight, options.signal).catch(() => [] as Candidate[]);
    await mapLimit(candidates, 4, consider);
    engine = "spotlight";
  }
  // Spotlight finds nothing in folders it doesn't index (excluded folders, some drives, temporary
  // folders), so an empty answer is checked by scanning.
  if (!spotlight || hits.length === 0) {
    engine = "scan";
    const links = new LinkTracker();
    const seen = new Set<string>();
    for (const folder of q.folders) {
      const stats: WalkStats = { count: 0, truncated: false, unreadable: [] };
      for await (const e of walk(
        folder,
        { includeHidden: q.includeHidden, signal: options.signal, onProgress: options.onProgress },
        stats,
      )) {
        if (e.isLink || seen.has(e.path) || (!e.isDir && !links.first(e))) continue;
        seen.add(e.path);
        await consider(e);
        if (hits.length >= limit) {
          truncated = true;
          break;
        }
      }
      truncated ||= stats.truncated;
      if (truncated) break;
    }
  }
  hits.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return {
    hits: hits.slice(0, limit),
    engine,
    totalBytes: hits.reduce((s, h) => s + (h.isDir ? 0 : h.size), 0),
    truncated: truncated || hits.length > limit,
  };
}

// MARK: Export and Smart Folders

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function exportResults(hits: SearchHit[], format: "csv" | "json" | "md"): string {
  const rows = hits.map((h) => ({
    name: basename(h.path),
    folder: dirname(h.path),
    path: h.path,
    size: h.isDir ? "" : String(h.size),
    modified: new Date(h.mtimeMs).toISOString(),
    match: h.detail ?? "",
  }));
  if (format === "json") return JSON.stringify(rows, null, 2) + "\n";
  if (format === "csv") {
    const head = "name,folder,path,size,modified,match";
    return (
      [head, ...rows.map((r) => [r.name, r.folder, r.path, r.size, r.modified, r.match].map(csvCell).join(","))].join(
        "\n",
      ) + "\n"
    );
  }
  const md = (v: string) => v.replace(/\|/g, "\\|");
  return (
    [
      "| Name | Folder | Size | Modified |",
      "| --- | --- | ---: | --- |",
      ...rows.map((r) => `| ${md(r.name)} | ${md(r.folder)} | ${r.size} | ${r.modified.slice(0, 10)} |`),
    ].join("\n") + "\n"
  );
}

const xml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A Finder Smart Folder (.savedSearch) for a Spotlight-compatible query, or undefined. */
export function smartFolderPlist(q: AdvancedQuery): string | undefined {
  const raw = toSpotlightQuery(q);
  if (!raw) return undefined;
  const scopes = q.folders.map((f) => `\t\t\t<string>${xml(f)}</string>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>CompatibleVersion</key>
\t<integer>1</integer>
\t<key>RawQuery</key>
\t<string>${xml(raw)}</string>
\t<key>RawQueryDict</key>
\t<dict>
\t\t<key>FinderFilesOnly</key>
\t\t<true/>
\t\t<key>RawQuery</key>
\t\t<string>${xml(raw)}</string>
\t\t<key>SearchScopes</key>
\t\t<array>
${scopes}
\t\t</array>
\t\t<key>UserFilesOnly</key>
\t\t<true/>
\t</dict>
\t<key>SearchCriteria</key>
\t<dict>
\t\t<key>FXScopeArrayOfPaths</key>
\t\t<array>
${scopes}
\t\t</array>
\t</dict>
</dict>
</plist>
`;
}

// MARK: Stored form

const FIELDS = new Set([
  "name",
  "extension",
  "kind",
  "size",
  "modified",
  "created",
  "content",
  "tag",
  "path",
  "checksum",
  "archive-entry",
]);

function validCondition(v: unknown): Condition | undefined {
  if (!isRecord(v) || typeof v.field !== "string" || !FIELDS.has(v.field)) return undefined;
  const s = (x: unknown) => (typeof x === "string" && x.length > 0 && x.length <= 500 ? x : undefined);
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined);
  switch (v.field) {
    case "name":
      return s(v.value) && ["contains", "is", "starts", "ends", "regex"].includes(v.op as string)
        ? { field: "name", op: v.op as "contains", value: v.value as string }
        : undefined;
    case "extension": {
      const values = Array.isArray(v.values)
        ? v.values.filter((e): e is string => typeof e === "string" && /^[a-z0-9_+-]{1,16}$/i.test(e))
        : [];
      return values.length ? { field: "extension", values: values.map((e) => e.toLowerCase()) } : undefined;
    }
    case "kind": {
      const values = Array.isArray(v.values)
        ? v.values.filter((k): k is FileKind => KIND_ORDER.includes(k as FileKind))
        : [];
      return values.length ? { field: "kind", values } : undefined;
    }
    case "size":
      return n(v.bytes) !== undefined && (v.op === "gt" || v.op === "lt")
        ? { field: "size", op: v.op, bytes: v.bytes as number }
        : undefined;
    case "modified":
    case "created":
      return n(v.days) !== undefined && (v.op === "within" || v.op === "older")
        ? { field: v.field, op: v.op, days: v.days as number }
        : undefined;
    case "content":
      return s(v.value) && (v.op === "contains" || v.op === "regex")
        ? { field: "content", op: v.op, value: v.value as string }
        : undefined;
    case "path":
      return s(v.value) && (v.op === "contains" || v.op === "excludes")
        ? { field: "path", op: v.op, value: v.value as string }
        : undefined;
    case "tag":
    case "checksum":
    case "archive-entry":
      return s(v.value) ? ({ field: v.field, value: v.value as string } as Condition) : undefined;
  }
  return undefined;
}

export function validateAdvancedQuery(v: unknown): AdvancedQuery | undefined {
  if (!isRecord(v) || hasDangerousKey(v)) return undefined;
  const folders = Array.isArray(v.folders)
    ? v.folders.filter((f): f is string => typeof f === "string" && f.startsWith("/"))
    : [];
  const conditions = Array.isArray(v.conditions)
    ? v.conditions.map(validCondition).filter((c): c is Condition => Boolean(c))
    : [];
  if (folders.length === 0 || conditions.length === 0) return undefined;
  return {
    folders: folders.slice(0, 20),
    match: v.match === "any" ? "any" : "all",
    conditions: conditions.slice(0, 20),
    ...(v.includeHidden === true ? { includeHidden: true } : {}),
    ...(v.includeFolders === true ? { includeFolders: true } : {}),
  };
}
