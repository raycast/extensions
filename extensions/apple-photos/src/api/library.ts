import { execFile, execFileSync } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { fileURLToPath } from "url";

import { type Asset, type MediaFilter, isUuid, photosId } from "./model";

/** Where photolibraryd records the System Photo Library, the one Photos opens, searches and exports from. */
const PHOTOLIBRARYD_PREFERENCES = join(
  homedir(),
  "Library/Containers/com.apple.photolibraryd/Data/Library/Preferences/com.apple.photolibraryd.plist",
);
const DEFAULT_LIBRARY = join(homedir(), "Pictures", "Photos Library.photoslibrary");

/**
 * The System Photo Library as photolibraryd records it, wherever it lives (renamed, on another
 * disk), else the default one in Pictures. A recorded library is kept even when its disk is not
 * connected, so the extension never reads an older library Photos is not using.
 */
export function systemLibraryPath(preferences = PHOTOLIBRARYD_PREFERENCES): string {
  try {
    const recorded = execFileSync("/usr/bin/plutil", ["-extract", "SystemLibraryPath", "raw", "-o", "-", preferences], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (recorded) return recorded.startsWith("file://") ? fileURLToPath(recorded) : recorded;
  } catch {
    // Not recorded (the library was never moved), or unreadable without Full Disk Access.
  }
  return DEFAULT_LIBRARY;
}

let resolvedLibrary: string | undefined;

/** The System Photo Library, resolved once per command. */
function libraryPath(): string {
  return (resolvedLibrary ??= systemLibraryPath());
}

/** The System Photo Library is not where macOS records it, or not in Pictures when it records none. */
export class LibraryMissingError extends Error {
  constructor() {
    super("Raycast can't find your System Photo Library. If it lives on an external disk, connect the disk.");
    this.name = "LibraryMissingError";
  }
}

/** Raycast may not read the library: macOS gives that to apps with Full Disk Access. */
export class LibraryAccessError extends Error {
  constructor() {
    super("Raycast can't read your Photos library. Give it Full Disk Access in System Settings.");
    this.name = "LibraryAccessError";
  }
}

/** Photos found items the System Photo Library does not hold: it is showing another library. */
export class OtherLibraryError extends Error {
  constructor() {
    super("Photos found matches that aren't in your System Photo Library, the one the extension reads.");
    this.name = "OtherLibraryError";
  }
}

/** Photos' private database changed in a way this extension does not know yet. */
export class LibrarySchemaError extends Error {
  constructor(detail: string) {
    super(`Photos' library changed in a way this version can't read (${detail}).`);
    this.name = "LibrarySchemaError";
  }
}

type Row = {
  uuid: string;
  filename: string | null;
  created: number | null;
  kind: number | null;
  subtype: number | null;
  favorite: number | null;
  adjusted: number | null;
  uti: string | null;
  duration: number | null;
};

/** What Photos shows in its Library: not trashed, not hidden, not a shared-album copy. */
const VISIBLE = "a.ZTRASHEDSTATE = 0 AND a.ZHIDDEN = 0 AND a.ZVISIBILITYSTATE = 0";

/** The condition each media filter adds, on `ZASSET a`. */
const FILTER_CONDITION: Record<MediaFilter, string> = {
  all: "1",
  photos: "a.ZKIND = 0",
  videos: "a.ZKIND = 1",
  screenshots: "a.ZKINDSUBTYPE = 10",
  favorites: "a.ZFAVORITE = 1",
};

const SELECT = `SELECT a.ZUUID AS uuid, COALESCE(aa.ZORIGINALFILENAME, a.ZFILENAME) AS filename,
  CAST(a.ZDATECREATED + 978307200 AS INTEGER) AS created, a.ZKIND AS kind, a.ZKINDSUBTYPE AS subtype,
  a.ZFAVORITE AS favorite, a.ZADJUSTMENTSSTATE AS adjusted, a.ZUNIFORMTYPEIDENTIFIER AS uti, a.ZDURATION AS duration
  FROM ZASSET a LEFT JOIN ZADDITIONALASSETATTRIBUTES aa ON aa.Z_PK = a.ZADDITIONALATTRIBUTES`;

/**
 * Runs `sql` through sqlite3, read-only, while Photos keeps the database open. The SQL goes in on
 * stdin: a search's list of ids can outgrow macOS' limit on a command's arguments.
 */
function sqlite(database: string, sql: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "/usr/bin/sqlite3",
      // A plain path, not a file: URI, so a library named "Family #2" or "100%" opens as named.
      ["-bail", "-readonly", "-json", database],
      { maxBuffer: 32 * 1024 * 1024, timeout: 15000, signal },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
    // sqlite3 may exit before reading it all (a database it can't open): its exit tells why.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(sql);
  });
}

/** Runs a query on the library's database, errors told apart by what the user can do about them. */
async function query(sql: string, signal?: AbortSignal): Promise<Row[]> {
  const library = libraryPath();
  if (!existsSync(library)) throw new LibraryMissingError();
  try {
    const stdout = await sqlite(join(library, "database", "Photos.sqlite"), sql, signal);
    return stdout.trim() ? (JSON.parse(stdout) as Row[]) : [];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const schema = /no such (column|table): [\w.]+/i.exec(message);
    if (schema) throw new LibrarySchemaError(schema[0]);
    if (/unable to open|authorization denied|operation not permitted|not authorized/i.test(message)) {
      throw new LibraryAccessError();
    }
    throw error;
  }
}

function toAsset(row: Row): Asset {
  return {
    uuid: row.uuid,
    id: photosId(row.uuid),
    filename: row.filename ?? row.uuid,
    date: new Date((row.created ?? 0) * 1000),
    kind: row.kind === 1 ? "video" : "photo",
    screenshot: row.subtype === 10,
    favorite: row.favorite === 1,
    edited: (row.adjusted ?? 0) > 0,
    uti: row.uti ?? "",
    duration: row.duration ?? 0,
  };
}

/** The newest visible items, newest first. */
export async function recentAssets(limit: number, filter: MediaFilter, signal?: AbortSignal): Promise<Asset[]> {
  const rows = await query(
    `${SELECT} WHERE ${VISIBLE} AND ${FILTER_CONDITION[filter]} ORDER BY a.ZDATECREATED DESC LIMIT ${Math.max(1, Math.floor(limit))};`,
    signal,
  );
  return rows.map(toAsset);
}

/** The visible items among `uuids` that pass `filter`, newest first. */
export async function assetsByUuid(uuids: string[], filter: MediaFilter, signal?: AbortSignal): Promise<Asset[]> {
  const valid = uuids.filter(isUuid);
  if (valid.length === 0) return [];
  const list = valid.map((uuid) => `'${uuid}'`).join(",");
  const rows = await query(
    `${SELECT} WHERE a.ZUUID IN (${list}) AND ${VISIBLE} AND ${FILTER_CONDITION[filter]} ORDER BY a.ZDATECREATED DESC;`,
    signal,
  );
  if (rows.length === 0) {
    // None shown: a filter or hidden items, unless the library holds none of them at all.
    const held = await query(`SELECT a.ZUUID AS uuid FROM ZASSET a WHERE a.ZUUID IN (${list}) LIMIT 1;`, signal);
    if (held.length === 0) throw new OtherLibraryError();
  }
  return rows.map(toAsset);
}

/** Whether the item holds edits now, or undefined when the library no longer has it. */
export async function isEdited(uuid: string): Promise<boolean | undefined> {
  if (!isUuid(uuid)) return undefined;
  const [row] = await query(`${SELECT} WHERE a.ZUUID = '${uuid}';`);
  return row && toAsset(row).edited;
}

/**
 * Where Photos keeps its own small thumbnail and larger preview of an item, by the layout of
 * `resources/derivatives` (private: the caller keeps a fallback when neither exists).
 */
export function derivativePaths(libraryPath: string, uuid: string): { small: string; large: string } {
  const root = join(libraryPath, "resources", "derivatives");
  return {
    small: join(root, "masters", uuid[0], `${uuid}_4_5005_c.jpeg`),
    large: join(root, uuid[0], `${uuid}_1_105_c.jpeg`),
  };
}

/** Photos' own thumbnail (the small one first) and preview (the large one first), when the library has them. */
export function derivatives(uuid: string): { thumbnail?: string; preview?: string } {
  const { small, large } = derivativePaths(libraryPath(), uuid);
  const hasSmall = existsSync(small);
  const hasLarge = existsSync(large);
  return {
    thumbnail: hasSmall ? small : hasLarge ? large : undefined,
    preview: hasLarge ? large : hasSmall ? small : undefined,
  };
}
