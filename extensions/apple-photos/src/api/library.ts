import { execFile, execFileSync } from "child_process";
import { existsSync, readdirSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { fileURLToPath } from "url";

import {
  type Asset,
  type Choice,
  type DateSpan,
  type Details,
  type Filter,
  type MediaFilter,
  cameraName,
  isUuid,
  lensName,
  likeContains,
  locationOf,
  parseDateQuery,
  photosId,
  whole,
} from "./model";
import { APPLE_EPOCH } from "./bplist";
import { searchPhotos } from "./photos-app";
import { readPlace } from "./place";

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

/**
 * Whether the library keeps its own copy of the item's original (`originals/<U>/<UUID>.<ext>`): a
 * library that copies what it imports does; one set not to copy points at the file it imported.
 */
export function libraryHoldsOriginal(uuid: string): boolean {
  if (!isUuid(uuid)) return false;
  try {
    return readdirSync(join(libraryPath(), "originals", uuid[0])).some((name) => name.startsWith(`${uuid}.`));
  } catch {
    return false;
  }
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

/** The database didn't answer in time: Photos holds it locked (an import, a migration) or the disk is slow. */
export class LibraryBusyError extends Error {
  constructor() {
    super("Photos is busy with your library, or its disk is slow. Try again in a moment.");
    this.name = "LibraryBusyError";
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
  editedAt: number | null;
  uti: string | null;
  duration: number | null;
  latitude: number | null;
  longitude: number | null;
  originalFile: string | null;
};

/** What Photos shows in its Library: not trashed, not hidden, not a shared-album copy. */
const VISIBLE = "a.ZTRASHEDSTATE = 0 AND a.ZHIDDEN = 0 AND a.ZVISIBILITYSTATE = 0";

/**
 * The condition each media filter adds, on `ZASSET a`. Portraits and Selfies follow the indexes
 * Photos keeps for those albums (`Z_Asset_forPortraitAlbum`, `Z_Asset_forSelfiesAlbum`).
 */
const MEDIA_CONDITION: Record<MediaFilter, string> = {
  all: "1",
  photos: "a.ZKIND = 0",
  videos: "a.ZKIND = 1",
  favorites: "a.ZFAVORITE = 1",
  live: "a.ZKIND = 0 AND a.ZKINDSUBTYPE = 2",
  // A photo with depth; a video with depth is Cinematic, not a Portrait.
  portraits: "a.ZKIND = 0 AND a.ZDEPTHTYPE <> 0",
  selfies: "a.ZDERIVEDCAMERACAPTUREDEVICE IN (1, 2)",
  panoramas: "a.ZKIND = 0 AND a.ZKINDSUBTYPE = 1",
  slomo: "a.ZKIND = 1 AND a.ZKINDSUBTYPE = 101",
  timelapse: "a.ZKIND = 1 AND a.ZKINDSUBTYPE = 102",
  screenshots: "a.ZKINDSUBTYPE = 10",
};

/** Faces Photos shows, on `ZDETECTEDFACE f`: not hidden, not in the trash. */
const SHOWN_FACE = "COALESCE(f.ZHIDDEN, 0) = 0 AND COALESCE(f.ZISINTRASH, 0) = 0";

/**
 * Newest first, ties in a fixed order: a page starts after the last item of the one before, so
 * items added or removed while someone scrolls neither repeat nor skip one. Only an item deleted
 * for good from Recently Deleted while it ends a page ends the list there, until a refresh.
 */
const NEWEST_FIRST = "a.ZDATECREATED DESC, a.Z_PK DESC";

/** Photos' dates count seconds from 2001-01-01, as a plist's do. */
const coreDataTime = (date: Date) => date.getTime() / 1000 - APPLE_EPOCH;

/** Taken within the span, on `ZASSET a`: from `start`, before `end`, a side left out open. */
function takenWithin({ start, end }: Partial<DateSpan>): string {
  const bounds: string[] = [];
  if (start) bounds.push(`a.ZDATECREATED >= ${coreDataTime(start)}`);
  if (end) bounds.push(`a.ZDATECREATED < ${coreDataTime(end)}`);
  return `(${bounds.join(" AND ") || "1"})`;
}

/** An album the user made, on `ZGENERICALBUM g`: not a smart or shared one, not in the trash, titled. */
const USER_ALBUM = "g.ZKIND = 2 AND g.ZTRASHEDSTATE = 0 AND TRIM(COALESCE(g.ZTITLE, '')) <> ''";

/** A person's name as Photos shows it, on `ZPERSON p`: the display name, else the full name, else ''. */
const PERSON_NAME = "TRIM(COALESCE(NULLIF(TRIM(p.ZDISPLAYNAME), ''), p.ZFULLNAME, ''))";

/** Items with their original filename, title and place, on `ZASSET a` and `ZADDITIONALASSETATTRIBUTES aa`. */
const FROM = "FROM ZASSET a LEFT JOIN ZADDITIONALASSETATTRIBUTES aa ON aa.Z_PK = a.ZADDITIONALATTRIBUTES";

const SELECT = `SELECT a.ZUUID AS uuid, COALESCE(aa.ZORIGINALFILENAME, a.ZFILENAME) AS filename,
  CAST(a.ZDATECREATED + ${APPLE_EPOCH} AS INTEGER) AS created, a.ZKIND AS kind, a.ZKINDSUBTYPE AS subtype,
  a.ZFAVORITE AS favorite, a.ZADJUSTMENTSSTATE AS adjusted, a.ZADJUSTMENTTIMESTAMP AS editedAt,
  a.ZUNIFORMTYPEIDENTIFIER AS uti, a.ZDURATION AS duration,
  a.ZLATITUDE AS latitude, a.ZLONGITUDE AS longitude, a.ZDIRECTORY || '/' || a.ZFILENAME AS originalFile
  ${FROM}`;

/** An item's reverse-geocode archive, as hex, on `aa`: `placeName` reads the place in it. */
const PLACE_ARCHIVE = "hex(aa.ZREVERSELOCATIONDATA)";

const placeName = (hex: string | null) => (hex ? readPlace(Buffer.from(hex, "hex")) : undefined);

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
async function query<T = Row>(sql: string, signal?: AbortSignal): Promise<T[]> {
  const library = libraryPath();
  if (!existsSync(library)) throw new LibraryMissingError();
  try {
    const stdout = await sqlite(join(library, "database", "Photos.sqlite"), sql, signal);
    return stdout.trim() ? (JSON.parse(stdout) as T[]) : [];
  } catch (error) {
    // Given up by the caller: not the library's doing.
    if (signal?.aborted) throw error;
    const message = error instanceof Error ? error.message : String(error);
    // Killed at sqlite's own time limit, or locked by Photos.
    if ((error as { killed?: boolean }).killed || /database (table )?is locked|database is busy/i.test(message)) {
      throw new LibraryBusyError();
    }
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
    live: row.subtype === 2,
    favorite: row.favorite === 1,
    edited: isAdjusted(row.adjusted),
    editedAt: row.editedAt ?? undefined,
    uti: row.uti ?? "",
    duration: row.duration ?? 0,
    location: locationOf(row.latitude, row.longitude),
    originalFile: row.originalFile ?? undefined,
  };
}

/**
 * The condition a filter adds, on `ZASSET a`: a media filter, an album's items, or the items where
 * a person's face shows. Ids reach the SQL only as the numbers `parseFilter` allows.
 */
async function filterCondition(filter: Filter): Promise<string> {
  if (filter.type === "media") return MEDIA_CONDITION[filter.media];
  if (filter.type === "person") {
    return `a.Z_PK IN (SELECT f.ZASSETFORFACE FROM ZDETECTEDFACE f WHERE f.ZPERSONFORFACE = ${filter.id} AND ${SHOWN_FACE})`;
  }
  const join = await findAlbumJoin();
  if (!join) throw new LibrarySchemaError("no table of album items");
  return `a.Z_PK IN (SELECT j.${join.assets} FROM ${join.tbl} j WHERE j.${join.albums} = ${filter.id})`;
}

/** Which items: those that pass a filter, and for a search those that match it. */
export type AssetCriteria = {
  /** A filter, or several that every item passes: the AI tools combine a media type, an album and a person. */
  filter?: Filter | Filter[];
  /** Taken within the span, or within any of several; a side left out is open. */
  taken?: Partial<DateSpan> | Partial<DateSpan>[];
  /** A search: items whose filename contains it, or taken in the year, month or day it names (`2024`, `2024-05`, `2024-05-17`). */
  text?: string;
  /** Photos' own answer to the search: these items match too. With no text, only these items. */
  uuids?: string[];
};

/** What the view reads: a page of the items that meet the criteria. */
export type AssetQuery = AssetCriteria & {
  limit: number;
  /** How many of the items to skip first: the AI tools page through the matches by number. */
  offset?: number;
  /** The UUID of the last item of the page before: this page starts after it. */
  after?: string;
};

const quoted = (uuids: string[]) =>
  uuids
    .filter(isUuid)
    .map((uuid) => `'${uuid}'`)
    .join(",");

/** The conditions, on `a` and `aa`, of the visible items that meet the criteria. */
async function conditions({ filter, taken, text, uuids }: AssetCriteria): Promise<string[]> {
  const where = [VISIBLE, ...(await Promise.all([filter ?? []].flat().map(filterCondition)))];
  if (taken) where.push(`(${[taken].flat().map(takenWithin).join(" OR ")})`);
  const matches: string[] = [];
  if (text !== undefined) {
    matches.push(`COALESCE(aa.ZORIGINALFILENAME, a.ZFILENAME) LIKE ${likeContains(text)} ESCAPE '\\'`);
    const span = parseDateQuery(text);
    if (span) matches.push(takenWithin(span));
  }
  if (uuids) matches.push(`a.ZUUID IN (${quoted(uuids)})`);
  if (matches.length > 0) where.push(`(${matches.join(" OR ")})`);
  return where;
}

/** A page of the visible items `query` asks for, newest first, each once. */
export async function findAssets(
  { limit, offset, after, ...criteria }: AssetQuery,
  signal?: AbortSignal,
): Promise<Asset[]> {
  const where = await conditions(criteria);
  if (after !== undefined) {
    if (!isUuid(after)) throw new Error("Not a Photos item");
    where.push(`(a.ZDATECREATED, a.Z_PK) < (SELECT b.ZDATECREATED, b.Z_PK FROM ZASSET b WHERE b.ZUUID = '${after}')`);
  }
  const rows = await query(
    `${SELECT} WHERE ${where.join(" AND ")} ORDER BY ${NEWEST_FIRST} LIMIT ${whole(limit, 1)}${offset ? ` OFFSET ${whole(offset, 0)}` : ""};`,
    signal,
  );
  return rows.map(toAsset);
}

/** How many visible items meet the criteria. */
export async function countAssets(criteria: AssetCriteria, signal?: AbortSignal): Promise<number> {
  const where = await conditions(criteria);
  const [row] = await query<{ count: number }>(
    `SELECT COUNT(*) AS count ${FROM} WHERE ${where.join(" AND ")};`,
    signal,
  );
  return row?.count ?? 0;
}

/** Library Stats' figures: the visible items taken within a span, by kind, and every visible item. */
export type KindCounts = { photos: number; videos: number; screenshots: number; library: number };

/**
 * `KindCounts` in one read: each kind as its media filter counts it (a screenshot is a photo too),
 * within the span, and the whole library, from one pass over the visible items.
 */
export async function countsByKind(taken: Partial<DateSpan>, signal?: AbortSignal): Promise<KindCounts> {
  const within = takenWithin(taken);
  const kind = (media: MediaFilter) => `COALESCE(SUM(${within} AND ${MEDIA_CONDITION[media]}), 0)`;
  const [row] = await query<KindCounts>(
    `SELECT ${kind("photos")} AS photos, ${kind("videos")} AS videos, ${kind("screenshots")} AS screenshots,
      COUNT(*) AS library FROM ZASSET a WHERE ${VISIBLE};`,
    signal,
  );
  return row ?? { photos: 0, videos: 0, screenshots: 0, library: 0 };
}

/** A mean Gregorian year, in seconds: whole years before a day stay whole over centuries. */
const YEAR_SECONDS = 31556952;

/** An item On This Day may show, and how many whole years before the day it was taken. */
export type EarlierAsset = Asset & { years: number };

/**
 * On This Day's choice: the visible items taken within any of the spans, screenshots left out, by
 * whole years before `now`, counted `earlyDays` early so that the same week some years ago is that
 * year's. At most `perYear` a year, so a year of many matches leaves room for the others: favorites
 * first, then in an order the day turns, the same all day and another the next. Fewest years first.
 */
export async function earlierAssets(
  spans: Partial<DateSpan>[],
  { now, earlyDays, perYear }: { now: Date; earlyDays: number; perYear: number },
  signal?: AbortSignal,
): Promise<EarlierAsset[]> {
  if (spans.length === 0) return [];
  const where = [...(await conditions({ taken: spans })), `NOT (${MEDIA_CONDITION.screenshots})`];
  const since = Math.floor(now.getTime() / 1000) + whole(earlyDays, 0) * 86400;
  const day = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
  // Knuth's multiplicative hash of when each was taken, turned by the day.
  const order = `(created * 2654435761 + ${Math.imul(day, 2654435761) >>> 0}) % 4294967296`;
  const rows = await query<Row & { years: number }>(
    `SELECT * FROM (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY years ORDER BY favorite DESC, ${order}, uuid) AS pick
      FROM (SELECT *, MAX(1, (${since} - created) / ${YEAR_SECONDS}) AS years FROM (${SELECT} WHERE ${where.join(" AND ")}))
    ) WHERE pick <= ${whole(perYear, 1)} ORDER BY years, pick;`,
    signal,
  );
  return rows.map((row) => ({ ...toAsset(row), years: row.years }));
}

/** The place Photos names for each item that has one, by UUID: the town and country Show Details shows. */
export async function placeNames(uuids: string[], signal?: AbortSignal): Promise<Map<string, string>> {
  const places = new Map<string, string>();
  if (uuids.length === 0) return places;
  const rows = await query<{ uuid: string; place: string | null }>(
    `SELECT a.ZUUID AS uuid, ${PLACE_ARCHIVE} AS place ${FROM}
      WHERE a.ZUUID IN (${quoted(uuids)}) AND aa.ZREVERSELOCATIONDATA IS NOT NULL;`,
    signal,
  );
  for (const { uuid, place } of rows) {
    const name = placeName(place);
    if (name) places.set(uuid, name);
  }
  return places;
}

/**
 * Photos' own search (`searchPhotos`): the UUIDs it found, once the System Photo Library is known
 * to hold them. It holds none of them when Photos is showing another library.
 */
export async function photosMatches(text: string, signal?: AbortSignal): Promise<string[]> {
  const uuids = await searchPhotos(text, signal);
  if (uuids.length === 0) return uuids;
  const held = await query(`SELECT 1 FROM ZASSET a WHERE a.ZUUID IN (${quoted(uuids)}) LIMIT 1;`, signal);
  if (held.length === 0) throw new OtherLibraryError();
  return uuids;
}

/** Whether Photos' adjustments state says the item holds edits. */
const isAdjusted = (adjusted: number | null) => (adjusted ?? 0) > 0;

/** The item's edits as the library holds them now; undefined when the library no longer has it. */
async function editState(uuid: string): Promise<Pick<Asset, "edited" | "editedAt"> | undefined> {
  if (!isUuid(uuid)) return undefined;
  const [row] = await query<Pick<Row, "adjusted" | "editedAt">>(
    `SELECT a.ZADJUSTMENTSSTATE AS adjusted, a.ZADJUSTMENTTIMESTAMP AS editedAt FROM ZASSET a WHERE a.ZUUID = '${uuid}';`,
  );
  return row && { edited: isAdjusted(row.adjusted), editedAt: row.editedAt ?? undefined };
}

/**
 * The item with its edits as the library holds them now: the grid read them when it loaded, and an
 * edit made in Photos since then must reach what is exported or read. As read when the library can't say.
 */
export async function withEditsNow(asset: Asset): Promise<Asset> {
  const now = await editState(asset.uuid).catch(() => undefined);
  return now ? { ...asset, ...now } : asset;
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

/** Where Photos keeps its render of an edited item, by the file's ending (`2_0_a.mov` for a video's). */
const renderPath = (libraryPath: string, uuid: string, ending: string) =>
  join(libraryPath, "resources", "renders", uuid[0], `${uuid}_${ending}`);

/** Where the library keeps an item's original. */
const originalPath = (libraryPath: string, asset: Pick<Asset, "originalFile">) =>
  asset.originalFile ? join(libraryPath, "originals", asset.originalFile) : undefined;

/**
 * Where a video plays from: Photos' render of an edited one (`resources/renders`), the original
 * of an unedited one. Neither is on the Mac when iCloud keeps the original.
 */
export function moviePath(
  libraryPath: string,
  asset: Pick<Asset, "uuid" | "edited" | "originalFile">,
): string | undefined {
  return asset.edited ? renderPath(libraryPath, asset.uuid, "2_0_a.mov") : originalPath(libraryPath, asset);
}

export type LibraryFiles = { thumbnail?: string; preview?: string; movie?: string };

/**
 * Where Photos keeps its larger preview of an item (about 1,000 px across), the one big enough to
 * read the text in it, whether or not the library has it.
 */
export const largePreviewPath = (uuid: string) => derivativePaths(libraryPath(), uuid).large;

/**
 * The full-size picture of a photo the library holds: Photos' render of an edited one, the original
 * of an unedited one; undefined when iCloud keeps it.
 */
export function fullSizePath(asset: Pick<Asset, "uuid" | "edited" | "originalFile">): string | undefined {
  const library = libraryPath();
  const candidates = asset.edited
    ? ["heic", "jpeg"].map((extension) => renderPath(library, asset.uuid, `1_201_a.${extension}`))
    : [originalPath(library, asset)];
  return candidates.find((path) => path !== undefined && existsSync(path));
}

const knownFiles = new Map<string, LibraryFiles>();

/** An edit changes where a video plays from. */
const filesKey = (asset: Pick<Asset, "uuid" | "edited">) => `${asset.uuid} ${asset.edited}`;

/**
 * Photos' own files for an item, when the library has them: its thumbnail (the small one first),
 * its preview (the large one first) and, for a video, the movie Quick Look plays. Looked up once
 * per item until `forgetFiles`: a few checks on disk each, a third of a second over a few thousand.
 */
export function libraryFiles(asset: Asset): LibraryFiles {
  const key = filesKey(asset);
  const known = knownFiles.get(key);
  if (known) return known;
  const library = libraryPath();
  const { small, large } = derivativePaths(library, asset.uuid);
  const hasSmall = existsSync(small);
  const hasLarge = existsSync(large);
  const movie = asset.kind === "video" ? moviePath(library, asset) : undefined;
  const files = {
    thumbnail: hasSmall ? small : hasLarge ? large : undefined,
    preview: hasLarge ? large : hasSmall ? small : undefined,
    movie: movie && existsSync(movie) ? movie : undefined,
  };
  knownFiles.set(key, files);
  return files;
}

/**
 * Looks the files up again, of every item or only of `assets`: Photos may have made a thumbnail or
 * downloaded a video since.
 */
export function forgetFiles(assets?: Pick<Asset, "uuid" | "edited">[]) {
  if (!assets) return knownFiles.clear();
  for (const asset of assets) knownFiles.delete(filesKey(asset));
}

type AlbumJoin = { tbl: string; albums: string; assets: string };
let albumJoin: Promise<AlbumJoin | undefined> | undefined;

/**
 * The table that puts items in albums. Core Data names it after the entity numbers it records in
 * `Z_PRIMARYKEY`, which change between versions of Photos (`Z_34ASSETS`, joining `Z_34ALBUMS` to
 * `Z_3ASSETS`, on macOS 27); undefined when it isn't there. Read once for every caller, so no
 * caller's signal stops it.
 */
function findAlbumJoin(): Promise<AlbumJoin | undefined> {
  albumJoin ??= query<AlbumJoin>(
    `SELECT t.tbl, t.albums, t.assets FROM (
        SELECT 'Z_' || al.Z_ENT || 'ASSETS' AS tbl, 'Z_' || al.Z_ENT || 'ALBUMS' AS albums, 'Z_' || a.Z_ENT || 'ASSETS' AS assets
        FROM Z_PRIMARYKEY al, Z_PRIMARYKEY a WHERE al.Z_NAME = 'Album' AND a.Z_NAME = 'Asset') t
      WHERE (SELECT COUNT(*) FROM pragma_table_info(t.tbl) WHERE name IN (t.albums, t.assets)) = 2;`,
  ).then(
    ([join]) => join,
    (error) => {
      albumJoin = undefined;
      throw error;
    },
  );
  return albumJoin;
}

/** `FROM … WHERE …` for the user's albums (`g`) that hold the item whose row is `asset`. */
const albumsOf = (join: AlbumJoin, asset: string) =>
  `FROM ${join.tbl} j JOIN ZGENERICALBUM g ON g.Z_PK = j.${join.albums} WHERE j.${join.assets} = ${asset} AND ${USER_ALBUM}`;

type DetailsRow = {
  width: number | null;
  height: number | null;
  fileSize: number | null;
  make: string | null;
  model: string | null;
  lens: string | null;
  iso: number | null;
  aperture: number | null;
  shutter: number | null;
  focalLength: number | null;
  place: string | null;
  title: string | null;
  caption: string | null;
  people: string | null;
  albums: string | null;
};

const clean = (value: string | null) => value?.trim() || undefined;
const positive = (value: number | null) => (value && value > 0 ? value : undefined);

const names = (json: string | null) => {
  const list = json ? (JSON.parse(json) as unknown[]) : [];
  return list.filter((name): name is string => typeof name === "string" && name.trim() !== "");
};

/** What Show Details adds to an item: camera, size, place, people, albums, title and caption. */
export async function assetDetails(uuid: string, signal?: AbortSignal): Promise<Details> {
  if (!isUuid(uuid)) throw new Error("Not a Photos item");
  const join = await findAlbumJoin();
  const albums = join
    ? `(SELECT json_group_array(title) FROM (SELECT DISTINCT TRIM(g.ZTITLE) AS title ${albumsOf(join, "a.Z_PK")} ORDER BY title))`
    : "NULL";
  const [row] = await query<DetailsRow>(
    `SELECT a.ZWIDTH AS width, a.ZHEIGHT AS height, aa.ZORIGINALFILESIZE AS fileSize,
      e.ZCAMERAMAKE AS make, e.ZCAMERAMODEL AS model, e.ZLENSMODEL AS lens, e.ZISO AS iso, e.ZAPERTURE AS aperture,
      e.ZSHUTTERSPEED AS shutter, e.ZFOCALLENGTH AS focalLength, ${PLACE_ARCHIVE} AS place,
      aa.ZTITLE AS title, d.ZLONGDESCRIPTION AS caption,
      (SELECT json_group_array(name) FROM (SELECT DISTINCT ${PERSON_NAME} AS name
        FROM ZDETECTEDFACE f JOIN ZPERSON p ON p.Z_PK = f.ZPERSONFORFACE
        WHERE f.ZASSETFORFACE = a.Z_PK AND ${SHOWN_FACE}) WHERE name <> '') AS people,
      ${albums} AS albums
    ${FROM}
    LEFT JOIN ZEXTENDEDATTRIBUTES e ON e.Z_PK = a.ZEXTENDEDATTRIBUTES
    LEFT JOIN ZASSETDESCRIPTION d ON d.ZASSETATTRIBUTES = aa.Z_PK
    WHERE a.ZUUID = '${uuid}';`,
    signal,
  );
  if (!row) throw new Error("Photos no longer has this item");
  return {
    width: row.width ?? 0,
    height: row.height ?? 0,
    fileSize: positive(row.fileSize),
    camera: cameraName(row.make, row.model),
    lens: lensName(row.lens, row.model),
    exposure: {
      iso: positive(row.iso),
      aperture: positive(row.aperture),
      shutter: positive(row.shutter),
      focalLength: positive(row.focalLength),
    },
    place: placeName(row.place),
    people: names(row.people),
    albums: names(row.albums),
    title: clean(row.title),
    caption: clean(row.caption),
  };
}

/** One of the user's albums: its row for the dropdown, its UUID for Photos. */
export type Album = Choice & { uuid: string };

/** The user's own albums with a title, not in the trash; none when this version can't read what they hold. */
export async function userAlbums(): Promise<Album[]> {
  if (!(await findAlbumJoin())) return [];
  return query<Album>(
    `SELECT g.Z_PK AS id, TRIM(g.ZTITLE) AS title, g.ZUUID AS uuid FROM ZGENERICALBUM g WHERE ${USER_ALBUM};`,
  );
}

/** Whether this version of Photos' library can be read for what albums hold. */
export const albumsReadable = async () => Boolean(await findAlbumJoin());

/** The user's albums, for an AI tool: when this version can't read them, a failure rather than none. */
export async function userAlbumsOrFail(): Promise<Album[]> {
  if (!(await albumsReadable())) throw new LibrarySchemaError("no table of album items");
  return userAlbums();
}

/** The UUIDs of the user's albums that hold the item. */
export async function albumsHolding(asset: Asset): Promise<string[]> {
  if (!isUuid(asset.uuid)) throw new Error("Not a Photos item");
  const join = await findAlbumJoin();
  if (!join) return [];
  const item = `(SELECT Z_PK FROM ZASSET WHERE ZUUID = '${asset.uuid}')`;
  const rows = await query<{ uuid: string }>(`SELECT g.ZUUID AS uuid ${albumsOf(join, item)};`);
  return rows.map((row) => row.uuid);
}

/** A person the user named: the name Photos shows (the short one, when there are two) and the full name. */
export type Person = Choice & { fullName: string };

/** The people the user named whose face Photos shows on a visible item. */
export async function namedPeople(): Promise<Person[]> {
  return query<Person>(
    `SELECT p.Z_PK AS id, ${PERSON_NAME} AS title, TRIM(COALESCE(p.ZFULLNAME, '')) AS fullName FROM ZPERSON p
      WHERE title <> '' AND EXISTS (SELECT 1 FROM ZDETECTEDFACE f JOIN ZASSET a ON a.Z_PK = f.ZASSETFORFACE
        WHERE f.ZPERSONFORFACE = p.Z_PK AND ${SHOWN_FACE} AND ${VISIBLE});`,
  );
}
