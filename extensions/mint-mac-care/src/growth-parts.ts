// Show Disk Growth by bucket (DZG-965): what grew, each part in the bucket Mint's last Scan puts it in. Yukun,
// 2026-11-23: "左边你列成 optimizable、safe to clean、yours，或者是说系统 … 这几个 bucket 下面它的子文件有什么？然后右面再列出它的增长
// 形状". Her "系统" is Keep. Mockup: https://claude.ai/artifact/QNmshuG3F5ade2qh3ajZ1f; the data behind it:
// design/raycast-disk-growth-2026-11-23/FINDINGS.md.
//
// A part is a folder of Mint's folder history (growth-history.ts). Its bucket is the one of the Scan row that holds
// it, as `disk.saved` answers (the Disk page's own verdict); a folder no row holds is Keep. A folder only partly held
// by rows is split: each row's growth in its bucket, the rest in Keep. A row that is a file (Mint keeps no line for
// it) takes its share of what the folder around it grew beside its folders, and what a home folder, one of its
// folders or one of ~/Library's grew beside its folders and rows is a part of its own, "Loose files", in Keep (review
// 12-03 C-F7: a 10 GB movie in Downloads was in no bucket). Pure, so the tests run exactly this.

import { LIST_ORDER } from "./free-disk-list";
import { formatSignedCompact } from "./mint-cli";
import { bucketsOf, emptyBucket } from "./mint-panes";
import type { DiskScan } from "./mint-panes";
import { daysBefore, localDay } from "./growth-history";
import type { FolderHistory } from "./growth-history";

/** The window "what grew" is measured over. */
export const WINDOW_DAYS = 7;
/** Smaller moves than this read as noise between two Scans (as the old view). */
export const STEADY_BYTES = 50_000_000;
/** In one app's parts, smaller moves are still worth naming. */
export const OWNER_STEADY_BYTES = 10_000_000;
/**
 * Parts kept for a bucket, largest growth first; each is listed (Yukun, 2026-11-23: "你自己要分好类，然后再 list out 不同的
 * 文件，右边再显示趋势"). A bucket with more is listed to here, then one row says how many more grew.
 */
export const PARTS_KEPT = 100;
/** A child that carries this share of its folder's growth is named instead of the folder. */
const DOMINANT = 0.75;

export type GrowthKey = "optimizable" | "safeToClean" | "yours" | "keep";
export const GROWTH_ORDER: GrowthKey[] = LIST_ORDER.filter((key): key is GrowthKey => key !== "look");

/** The bucket menu: the answer's buckets, or before the first answer each bucket by its own name (review 12-03 C-F23). */
export function growthMenu(model?: Pick<GrowthModel, "buckets">): Array<{ key: GrowthKey; title: string }> {
  return model?.buckets ?? GROWTH_ORDER.map((key) => ({ key, title: emptyBucket(key).title }));
}

/** One row of Mint's last Scan: where it is and the bucket it is in. */
export type ScanRow = { path: string; bucket: GrowthKey; title: string; chip?: string; bytes: number };
/** One entry of Mint's disk map (`volume-atlas-v2.json`): who owns a path, and its size. */
export type AtlasEntry = { label: string; path: string; bytes: number };

/** A day's last reading (ms) and the size then, or null where the folder was not there. */
export type Point = [number, number | null];
export type GrowthPart = {
  path: string;
  title: string;
  subtitle?: string;
  owner?: string;
  bucket: GrowthKey;
  /** Over the window; null for a part Mint keeps no line for (its size alone). */
  change: number | null;
  now: number;
  points: Point[];
  grewMost: Array<{ title: string; change: number }>;
  pattern?: string;
  /** Mint's whole label for a Scan row, when the title is its first part. */
  about?: string;
  /** Gone since: no Show in Finder. */
  gone?: boolean;
};
export type GrowthBucket = {
  key: GrowthKey;
  title: string;
  color: string;
  change: number;
  grew: number;
  parts: GrowthPart[];
};
export type GrowthModel = {
  buckets: GrowthBucket[];
  /** The window's first day's last reading, and the newest reading (ms). */
  windowStart: number;
  newestAt: number;
  /** Where the buckets came from: Mint's answer, or the Scan's file when Mint did not answer. */
  rowsFrom: "mint" | "file";
};

// ---------------------------------------------------------------------------
// The inputs.
// ---------------------------------------------------------------------------

/** Mint's last Scan as `disk.saved` answers it, in the Disk page's buckets (Keep holds every row no other takes). */
export function rowsFromSaved(scan: { sections?: DiskScan["sections"] } | undefined): ScanRow[] {
  if (!scan?.sections) return [];
  return bucketsOf({ sessionID: "", sections: scan.sections }, undefined, true, undefined, true).flatMap((bucket) =>
    bucket.entries.map((entry) => ({
      path: entry.path,
      bucket: bucket.key === "look" ? "yours" : bucket.key,
      title: entry.title,
      chip: entry.detail,
      bytes: entry.bytes,
    })),
  );
}

/**
 * The closest reading of `last-scan.json` when Mint does not answer: the Disk page decides each row's bucket when it
 * answers, so the file has only the row's kind (FINDINGS.md: caches, developer junk, junk and old Git objects are Safe
 * to clean; large files and copies are Yours). A kind not listed here stays out, and its folder reads as Keep.
 */
const CATEGORY_BUCKET: Record<string, GrowthKey> = {
  "app-caches": "safeToClean",
  "dev-caches": "safeToClean",
  junk: "safeToClean",
  "large-git": "safeToClean",
  "large-files": "yours",
  duplicates: "yours",
};
export function rowsFromLastScan(json: unknown): { rows: ScanRow[]; savedAt?: number } | undefined {
  const file = json as { savedAt?: unknown; result?: { items?: unknown } } | null;
  if (!file || typeof file !== "object" || !Array.isArray(file.result?.items)) return undefined;
  const rows: ScanRow[] = [];
  for (const raw of file.result.items as Array<Record<string, unknown>>) {
    const bucket = CATEGORY_BUCKET[String(raw?.category)];
    if (!bucket || typeof raw.path !== "string" || !raw.path.startsWith("/")) continue;
    rows.push({
      path: raw.path,
      bucket,
      title: typeof raw.label === "string" && raw.label ? raw.label : baseName(raw.path),
      chip: typeof raw.sourceDisplayName === "string" ? raw.sourceDisplayName : undefined,
      bytes: typeof raw.sizeBytes === "number" ? raw.sizeBytes : 0,
    });
  }
  const savedAt = typeof file.savedAt === "string" ? Date.parse(file.savedAt) : NaN;
  return { rows, savedAt: Number.isFinite(savedAt) ? savedAt : undefined };
}

export function atlasEntries(json: unknown): AtlasEntry[] {
  const atlas = json as { buckets?: Array<{ entries?: Array<Record<string, unknown>> }> } | null;
  const out: AtlasEntry[] = [];
  for (const bucket of atlas?.buckets ?? []) {
    for (const entry of bucket?.entries ?? []) {
      if (typeof entry?.path !== "string" || !entry.path.startsWith("/")) continue;
      out.push({
        label: typeof entry.label === "string" ? entry.label : "",
        path: comparablePath(entry.path),
        bytes: typeof entry.bytes === "number" ? entry.bytes : 0,
      });
    }
  }
  return out;
}

/**
 * Folder names that are one product under different spellings: Mint's own table (VolumeAtlas.swift `sourceAliases`,
 * "THE single definition"), so a part is owned by the name Mint's Disk page and the old view give it.
 */
export const SOURCE_ALIASES: Record<string, string> = {
  Code: "Visual Studio Code",
  "Code - Insiders": "VS Code Insiders",
  Google: "Google Chrome",
  "Google Chrome": "Google Chrome",
  "com.google.Chrome": "Google Chrome",
  Firefox: "Firefox",
  "zoom.us": "Zoom",
  Slack: "Slack",
  discord: "Discord",
  Spotify: "Spotify",
  "com.spotify.client": "Spotify",
  Cursor: "Cursor",
  ".cursor": "Cursor",
  Claude: "Claude",
  ".claude": "Claude",
  "com.anthropic.claudefordesktop": "Claude",
  Codex: "Codex",
  ".codex": "Codex",
  "com.openai.codex": "Codex",
  Notion: "Notion",
  Figma: "Figma",
  Arc: "Arc",
  MobileSync: "iPhone & iPad backups",
  Dropbox: "Dropbox",
  Steam: "Steam",
  JetBrains: "JetBrains IDEs",
  Parallels: "Parallels Desktop",
  Docker: "Docker",
  "com.docker.docker": "Docker",
  "com.tencent.xinWeChat": "WeChat",
  "com.tencent.qq": "QQ",
};

/** VolumeAtlas.swift `canonicalSourceName`: the owner of a disk-map entry. */
export function canonicalSourceName(label: string, path: string): string {
  const leaf = baseName(path);
  if (SOURCE_ALIASES[leaf]) return SOURCE_ALIASES[leaf];
  if (SOURCE_ALIASES[label]) return SOURCE_ALIASES[label];
  if (leaf.includes(".") && !leaf.endsWith(".app")) {
    const tail = leaf.split(".").pop() ?? "";
    if (tail.length > 2 && SOURCE_ALIASES[tail]) return SOURCE_ALIASES[tail];
  }
  return label || leaf;
}

/** A Scan row's name: Mint's label up to its first " — " (the rest says more and is shown under the line). */
export function rowTitle(label: string): string {
  const cut = label.indexOf(" — ");
  return cut > 0 ? label.slice(0, cut) : label;
}

function comparablePath(path: string): string {
  const dataRoot = "/System/Volumes/Data";
  if (path === dataRoot) return "/";
  return path.startsWith(`${dataRoot}/`) ? path.slice(dataRoot.length) : path;
}

function baseName(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed.slice(trimmed.lastIndexOf("/") + 1) || trimmed;
}

function parentPath(path: string): string | undefined {
  const slash = path.lastIndexOf("/");
  return slash > 0 ? path.slice(0, slash) : undefined;
}

// ---------------------------------------------------------------------------
// The model.
// ---------------------------------------------------------------------------

/** What `growthModel` worked out, kept while the view is open so an app's parts can be listed (⌘↵). */
export type GrowthIndex = {
  ownerOf: (path: string) => string | undefined;
  /** The app a path belongs to, when Mint's disk map has that app in /Applications: ⌘↵ lists it part by part. */
  appOf: (path: string) => string | undefined;
  ownerParts: (owner: string) => { summary: GrowthPart; parts: GrowthPart[] } | undefined;
};

export function growthModel(input: {
  history: FolderHistory;
  rows: ScanRow[];
  atlas: AtlasEntry[];
  /** Mint's history roots: the home folder, then /private/tmp. */
  home: string;
  rowsFrom: GrowthModel["rowsFrom"];
  windowDays?: number;
  steady?: number;
}): { model: GrowthModel; index: GrowthIndex } {
  const { history, home } = input;
  const steady = input.steady ?? STEADY_BYTES;
  const columns = history.kib;
  const lastCol = columns.length - 1;
  const target = daysBefore(localDay(history.newestAt), input.windowDays ?? WINDOW_DAYS);
  let startCol = 0;
  for (let c = 0; c < columns.length; c += 1) if (history.days[c] <= target) startCol = c;
  const at = (c: number, id: number) => (id < columns[c].length ? columns[c][id] : -1);
  const bytesAt = (c: number, id: number) => Math.max(0, at(c, id)) * 1024;

  // The folders there at the window's start or now, and how they nest.
  const idOf = new Map<string, number>();
  const ids: number[] = [];
  for (let id = 0; id < history.paths.length; id += 1) {
    if (at(startCol, id) >= 0 || at(lastCol, id) >= 0) {
      idOf.set(history.paths[id], id);
      ids.push(id);
    }
  }
  const delta = new Map<number, number>();
  for (const id of ids) delta.set(id, bytesAt(lastCol, id) - bytesAt(startCol, id));
  const parentOf = new Map<number, number>();
  const children = new Map<number, number[]>();
  const recordedAbove = (path: string): number | undefined => {
    let up = parentPath(path);
    while (up !== undefined && !idOf.has(up)) up = parentPath(up);
    return up === undefined ? undefined : idOf.get(up);
  };
  for (const id of ids) {
    const parent = recordedAbove(history.paths[id]);
    if (parent === undefined) continue;
    parentOf.set(id, parent);
    (children.get(parent) ?? children.set(parent, []).get(parent)!).push(id);
  }
  // What a folder holds beside the folders Mint records in it: its own files, and folders under Mint's floor. Worked
  // out once a folder, for every day (one number a day for each folder asked: a container, or one a file row is in).
  const looseLines = new Map<number, Float64Array>();
  const looseAt = (c: number, id: number) => {
    let line = looseLines.get(id);
    if (!line) {
      const kids = children.get(id) ?? [];
      line = Float64Array.from(columns, (_, k) => bytesAt(k, id) - kids.reduce((sum, kid) => sum + bytesAt(k, kid), 0));
      looseLines.set(id, line);
    }
    return line[c];
  };
  const looseChange = (id: number) => looseAt(lastCol, id) - looseAt(startCol, id);
  const roots = [home, "/private/tmp"];
  const rel = (path: string): { root: string; parts: string[] } | undefined => {
    for (const root of roots) {
      if (path === root) return { root, parts: [] };
      if (path.startsWith(`${root}/`)) return { root, parts: path.slice(root.length + 1).split("/") };
    }
    return undefined;
  };
  // A container is named by what is in it: the home folder, its folders, ~/Library's folders, /private/tmp.
  const isContainer = (id: number) => {
    const where = rel(history.paths[id]);
    if (!where) return parentOf.get(id) === undefined;
    if (where.root === home)
      return where.parts.length <= 1 || (where.parts[0] === "Library" && where.parts.length === 2);
    return where.parts.length === 0;
  };

  // The Scan's rows: the one holding a folder decides its bucket; only the outermost row of a nest counts.
  const rowAt = new Map<string, ScanRow>();
  for (const row of input.rows) if (!rowAt.has(row.path)) rowAt.set(row.path, row);
  const rowOver = (path: string, self = true): ScanRow | undefined => {
    let found: ScanRow | undefined;
    for (let up: string | undefined = self ? path : parentPath(path); up !== undefined; up = parentPath(up)) {
      const row = rowAt.get(up);
      if (row) found = row;
    }
    return found;
  };
  const coveredMemo = new Map<number, boolean>();
  const covered = (id: number) => {
    let value = coveredMemo.get(id);
    if (value === undefined) coveredMemo.set(id, (value = rowOver(history.paths[id]) !== undefined));
    return value;
  };
  // Rows that are folders Mint keeps a line for, and what the folders above them hold beside them.
  const rowUnits: number[] = [];
  for (const row of rowAt.values()) {
    const id = idOf.get(row.path);
    if (id !== undefined && !rowOver(row.path, false)) rowUnits.push(id);
  }
  // Rows that are files, or folders under Mint's floor: Mint keeps no line for them. Each takes, up to its own size,
  // what the folder Mint records around it grew beside its folders, the largest row first; its line is that folder's
  // loose files, lowered to end at its size. Approximate until Mint's own answer (1.2.6), like a folder row that takes
  // its whole folder's growth: a file that was already there takes growth that other loose files made.
  // Bounded by the Scan's rows: one share each, one pass largest first (10,000 rows in one folder, ten times the 977
  // Yours rows Free Disk's test lists, in test/growth-loose.test.mts).
  type FileShare = { row: ScanRow; folder: number; change: number; line: (c: number) => number };
  const fileShares: FileShare[] = [];
  const filesIn = new Map<number, FileShare[]>();
  /** Per folder: the loose growth its file rows took. */
  const taken = new Map<number, number>();
  for (const row of [...rowAt.values()].sort((a, b) => b.bytes - a.bytes)) {
    if (idOf.has(row.path) || rowOver(row.path, false)) continue;
    const folder = recordedAbove(row.path);
    if (folder === undefined) continue;
    const size = Math.max(0, row.bytes);
    const lower = looseAt(lastCol, folder) - size;
    const share: FileShare = {
      row,
      folder,
      change: Math.max(0, Math.min(size, looseChange(folder) - (taken.get(folder) ?? 0))),
      line: (c) => Math.min(size, Math.max(0, looseAt(c, folder) - lower)),
    };
    taken.set(folder, (taken.get(folder) ?? 0) + share.change);
    (filesIn.get(folder) ?? filesIn.set(folder, []).get(folder)!).push(share);
    fileShares.push(share);
  }
  const resid = new Map(delta);
  /** The lines of the rows inside a folder: what its part leaves out. */
  const rowsInside = new Map<number, Array<(c: number) => number>>();
  const inside = (id: number, change: number, line: (c: number) => number) => {
    for (let up: number | undefined = id; up !== undefined; up = parentOf.get(up)) {
      resid.set(up, (resid.get(up) ?? 0) - change);
      (rowsInside.get(up) ?? rowsInside.set(up, []).get(up)!).push(line);
    }
  };
  for (const id of rowUnits) {
    const parent = parentOf.get(id);
    if (parent !== undefined) inside(parent, delta.get(id) ?? 0, (c) => bytesAt(c, id));
  }
  for (const share of fileShares) inside(share.folder, share.change, share.line);
  /** What a folder grew beside its folders and the file rows in it. */
  const ownChange = (id: number) => looseChange(id) - (taken.get(id) ?? 0);

  // Owners, from the disk map.
  const atlasAt = new Map<string, AtlasEntry>();
  for (const entry of input.atlas) if (!atlasAt.has(entry.path)) atlasAt.set(entry.path, entry);
  const ownerOf = (path: string): string | undefined => {
    for (let up: string | undefined = path; up !== undefined; up = parentPath(up)) {
      const entry = atlasAt.get(up);
      if (entry) return canonicalSourceName(entry.label, entry.path);
    }
    return undefined;
  };

  const apps = new Set(
    input.atlas
      .filter((entry) => /^\/Applications\/[^/]+\.app$/.test(entry.path))
      .map((entry) => canonicalSourceName(entry.label, entry.path)),
  );
  const appOf = (path: string) => {
    const owner = ownerOf(path);
    return owner && apps.has(owner) ? owner : undefined;
  };

  const pointsOf = (id: number, less: Array<(c: number) => number> = [], size = bytesAt): Point[] =>
    columns.map((_, c) => {
      if (at(c, id) < 0) return [history.readAt[c], null];
      return [history.readAt[c], Math.max(0, size(c, id) - less.reduce((sum, line) => sum + line(c), 0))];
    });
  const grewMost = (kids: number[], sign: number, of: Map<number, number>) =>
    kids
      .filter((kid) => Math.sign(of.get(kid) ?? 0) === sign && Math.abs(of.get(kid) ?? 0) >= OWNER_STEADY_BYTES)
      .sort((a, b) => Math.abs(of.get(b) ?? 0) - Math.abs(of.get(a) ?? 0))
      .slice(0, 2)
      .map((kid) => ({ title: baseName(history.paths[kid]), change: of.get(kid) ?? 0 }));

  const rowPart = (id: number, row: ScanRow): GrowthPart => {
    const path = history.paths[id];
    const change = delta.get(id) ?? 0;
    const points = pointsOf(id);
    const title = rowTitle(row.title);
    return {
      path,
      title,
      ...(title !== row.title ? { about: row.title } : {}),
      subtitle: row.chip,
      owner: ownerOf(path),
      bucket: row.bucket,
      change,
      now: bytesAt(lastCol, id),
      points,
      grewMost: grewMost(children.get(id) ?? [], Math.sign(change), delta),
      pattern: patternOf(points, startCol),
      ...(at(lastCol, id) < 0 ? { gone: true } : {}),
    };
  };
  const keepPart = (id: number): GrowthPart => {
    const path = history.paths[id];
    const change = resid.get(id) ?? 0;
    const points = pointsOf(id, rowsInside.get(id));
    const owner = ownerOf(path);
    const parent = parentOf.get(id);
    return {
      path,
      title: baseName(path),
      subtitle: owner ?? (parent !== undefined ? baseName(history.paths[parent]) : undefined),
      owner,
      bucket: "keep",
      change,
      now: points[lastCol][1] ?? 0,
      points,
      grewMost: grewMost(
        (children.get(id) ?? []).filter((kid) => !covered(kid)),
        Math.sign(change),
        resid,
      ),
      pattern: patternOf(points, startCol),
      ...(at(lastCol, id) < 0 ? { gone: true } : {}),
    };
  };
  /** What a container grew beside its folders and rows: its loose files, in Keep. */
  const loosePart = (id: number, change: number): GrowthPart => {
    const path = history.paths[id];
    const points = pointsOf(
      id,
      filesIn.get(id)?.map((share) => share.line),
      looseAt,
    );
    return {
      path,
      title: baseName(path),
      subtitle: "Loose files",
      owner: ownerOf(path),
      bucket: "keep",
      change,
      now: points[lastCol][1] ?? 0,
      points,
      grewMost: [],
      pattern: patternOf(points, startCol),
      ...(at(lastCol, id) < 0 ? { gone: true } : {}),
    };
  };
  const filePart = (share: FileShare): GrowthPart => {
    const { row } = share;
    const title = rowTitle(row.title);
    const points: Point[] = columns.map((_, c) => [history.readAt[c], at(c, share.folder) < 0 ? null : share.line(c)]);
    return {
      path: row.path,
      title,
      ...(title !== row.title ? { about: row.title } : {}),
      subtitle: row.chip,
      owner: ownerOf(row.path),
      bucket: row.bucket,
      change: share.change,
      now: Math.max(0, row.bytes),
      points,
      grewMost: [],
      pattern: patternOf(points, startCol),
    };
  };
  // How deep a part may be: two folders under the disk-map entry that owns it (so an app's parts are its own folders,
  // not hashed cache folders), else four under the home folder or /private/tmp.
  const depthOf = (path: string) => path.split("/").length - 1;
  const deepest = (path: string): number => {
    for (let up: string | undefined = path; up !== undefined; up = parentPath(up)) {
      if (atlasAt.has(up)) return depthOf(up) + 2;
      if (roots.includes(up)) return depthOf(up) + 4;
    }
    return depthOf(path);
  };
  const isBundle = (path: string) => /\.(app|framework|bundle|plugin|appex)$/.test(path);
  /** Names where growth no row holds went: a folder whose growth is spread, or deeper while one child carries it. */
  const decompose = (start: number[], least: number, container: (id: number) => boolean): GrowthPart[] => {
    const out: GrowthPart[] = [];
    const stack = [...start];
    while (stack.length) {
      const id = stack.pop()!;
      if (covered(id)) continue;
      const kids = (children.get(id) ?? []).filter((kid) => !covered(kid));
      const r = resid.get(id) ?? 0;
      if (container(id)) {
        const own = ownChange(id);
        if (Math.abs(own) >= least) out.push(loosePart(id, own));
        stack.push(...kids);
        continue;
      }
      if (Math.abs(r) < least) {
        stack.push(...kids);
        continue;
      }
      const path = history.paths[id];
      if (isBundle(path) || depthOf(path) >= deepest(path)) {
        out.push(keepPart(id));
        continue;
      }
      const sign = Math.sign(r);
      const largest = kids.reduce(
        (most, kid) => (Math.sign(resid.get(kid) ?? 0) === sign ? Math.max(most, Math.abs(resid.get(kid) ?? 0)) : most),
        0,
      );
      if (largest >= DOMINANT * Math.abs(r)) {
        stack.push(...kids);
        continue;
      }
      out.push(keepPart(id));
    }
    return out;
  };

  const topLevel = ids.filter((id) => parentOf.get(id) === undefined);
  const parts = [
    ...rowUnits.map((id) => rowPart(id, rowAt.get(history.paths[id])!)),
    ...fileShares.map(filePart),
    ...decompose(topLevel, steady, isContainer),
  ];
  const buckets: GrowthBucket[] = GROWTH_ORDER.map((key) => {
    const grew = parts
      .filter((part) => part.bucket === key && (part.change ?? 0) >= steady)
      .sort((a, b) => (b.change ?? 0) - (a.change ?? 0));
    const { title, color } = emptyBucket(key);
    return {
      key,
      title,
      color,
      change: grew.reduce((sum, part) => sum + (part.change ?? 0), 0),
      grew: grew.length,
      parts: grew.slice(0, PARTS_KEPT),
    };
  });

  const ownerParts = (owner: string) => {
    const entries = input.atlas.filter((entry) => canonicalSourceName(entry.label, entry.path) === owner);
    if (!entries.length) return undefined;
    const outermost = entries.filter(
      (entry) => !entries.some((other) => other !== entry && entry.path.startsWith(`${other.path}/`)),
    );
    const measured = outermost.map((entry) => idOf.get(entry.path)).filter((id): id is number => id !== undefined);
    const inOwner = (path: string) =>
      outermost.some((entry) => path === entry.path || path.startsWith(`${entry.path}/`));
    const roots = new Set(measured);
    const ownFiles = fileShares.filter(
      (share) => inOwner(share.row.path) && Math.abs(share.change) >= OWNER_STEADY_BYTES,
    );
    const ownFileRows = new Set(ownFiles.map((share) => share.row));
    const found: GrowthPart[] = [
      ...rowUnits
        .filter((id) => inOwner(history.paths[id]))
        .map((id) => rowPart(id, rowAt.get(history.paths[id])!))
        .filter((part) => Math.abs(part.change ?? 0) >= OWNER_STEADY_BYTES),
      ...ownFiles.map(filePart),
      ...decompose(measured, OWNER_STEADY_BYTES, (id) => roots.has(id)),
    ];
    // What Mint keeps no line for: the app itself and Scan rows outside the folders it records.
    const sizeOnly: GrowthPart[] = [
      ...outermost
        .filter((entry) => !idOf.has(entry.path))
        .map((entry) => {
          const row = rowOver(entry.path);
          return {
            path: entry.path,
            title: entry.path.endsWith(".app") ? "The app itself" : baseName(entry.path),
            subtitle: entry.path.endsWith(".app") ? baseName(entry.path) : undefined,
            owner,
            bucket: row?.bucket ?? "keep",
            change: null,
            now: entry.bytes,
            points: [],
            grewMost: [],
          } satisfies GrowthPart;
        }),
      ...[...rowAt.values()]
        .filter((row) => inOwner(row.path) && !idOf.has(row.path) && !rowOver(row.path, false))
        .filter((row) => !outermost.some((entry) => entry.path === row.path))
        .filter((row) => !ownFileRows.has(row))
        .map(
          (row) =>
            ({
              path: row.path,
              title: rowTitle(row.title),
              ...(rowTitle(row.title) !== row.title ? { about: row.title } : {}),
              subtitle: row.chip,
              owner,
              bucket: row.bucket,
              change: null,
              now: row.bytes,
              points: [],
              grewMost: [],
            }) satisfies GrowthPart,
        ),
    ];
    const sumPoints: Point[] = columns.map((_, c) => {
      const values = measured.map((id) => at(c, id));
      return [
        history.readAt[c],
        values.some((value) => value >= 0) ? values.reduce((sum, v) => sum + Math.max(0, v) * 1024, 0) : null,
      ];
    });
    const change = measured.reduce((sum, id) => sum + (delta.get(id) ?? 0), 0);
    const summary: GrowthPart = {
      path: outermost[0].path,
      title: `All of ${owner}`,
      owner,
      bucket: "keep",
      change: measured.length ? change : null,
      now:
        measured.reduce((sum, id) => sum + bytesAt(lastCol, id), 0) +
        sizeOnly
          .filter((part) => outermost.some((entry) => entry.path === part.path))
          .reduce((sum, part) => sum + part.now, 0),
      points: measured.length ? sumPoints : [],
      grewMost: [],
      pattern: measured.length ? patternOf(sumPoints, startCol) : undefined,
    };
    const order = (part: GrowthPart) => GROWTH_ORDER.indexOf(part.bucket);
    return {
      summary,
      parts: [...found, ...sizeOnly].sort(
        (a, b) => order(a) - order(b) || Math.abs(b.change ?? b.now) - Math.abs(a.change ?? a.now),
      ),
    };
  };

  return {
    model: {
      buckets,
      windowStart: history.readAt[startCol],
      newestAt: history.newestAt,
      rowsFrom: input.rowsFrom,
    },
    index: { ownerOf, appOf, ownerParts },
  };
}

// ---------------------------------------------------------------------------
// Words (drafts for Yukun).
// ---------------------------------------------------------------------------

function shortDay(ms: number): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(ms));
}

/** The line's shape in a few words: how it grew in the window, from one value a day. */
export function patternOf(points: Point[], windowStartIndex: number): string | undefined {
  // A folder that was not there counts as empty: it grew from nothing.
  const values = points.map(([, bytes]) => bytes ?? 0);
  const known = values.slice(windowStartIndex);
  if (known.length < 2) return undefined;
  // Clears: a day that lost a quarter or more, and grew back after.
  let clears = 0;
  for (let i = 1; i < values.length; i += 1) {
    const before = values[i - 1];
    const now = values[i];
    if (before > 0 && now <= before * 0.75 && values.slice(i + 1).some((value) => value > now)) clears += 1;
  }
  if (clears >= 2) return "Comes back after each clean";
  const change = known[known.length - 1] - known[0];
  if (Math.abs(change) < OWNER_STEADY_BYTES) return "About the same";
  let biggest = 0;
  let biggestAt = 0;
  let ups = 0;
  let steps = 0;
  for (let i = windowStartIndex + 1; i < values.length; i += 1) {
    const before = values[i - 1];
    const now = values[i];
    steps += 1;
    if (Math.sign(now - before) === Math.sign(change) || now === before) ups += 1;
    if (Math.abs(now - before) > Math.abs(biggest)) {
      biggest = now - before;
      biggestAt = points[i][0];
    }
  }
  if (Math.sign(biggest) === Math.sign(change) && Math.abs(biggest) >= 0.7 * Math.abs(change))
    return `${change > 0 ? "Jumped" : "Dropped"} on ${shortDay(biggestAt)}`;
  if (change < 0) return "Shrinking";
  if (steps && ups / steps >= 0.7) return "Grows steadily";
  return "Grows on and off";
}

/** The window in words: "in 7 days", or "since Nov 16" when the readings do not span a week. */
export function windowWords(windowStart: number, newestAt: number): string {
  const days = Math.round((newestAt - windowStart) / 86_400_000);
  return days >= 6 && days <= 8 ? "in 7 days" : `since ${shortDay(windowStart)}`;
}

export function changeWords(change: number, windowStart: number, newestAt: number): string {
  const when = windowWords(windowStart, newestAt);
  return Math.abs(change) < STEADY_BYTES ? `about the same ${when}` : `${formatSignedCompact(change)} ${when}`;
}

/** A section's header: how much its parts grew and how many ("+7.2 GB · 20 grew"). */
export function bucketSubtitle(bucket: Pick<GrowthBucket, "change" | "grew">): string {
  return bucket.grew ? `${formatSignedCompact(bucket.change)} · ${bucket.grew} grew` : "nothing grew";
}

/** The parts that grew beyond the `PARTS_KEPT` a bucket lists: how many, and by how much in all. */
export function moreOf(
  bucket: Pick<GrowthBucket, "change" | "grew" | "parts">,
): { count: number; change: number } | undefined {
  if (bucket.grew <= bucket.parts.length) return undefined;
  const shown = bucket.parts.reduce((sum, part) => sum + (part.change ?? 0), 0);
  return { count: bucket.grew - bucket.parts.length, change: bucket.change - shown };
}
