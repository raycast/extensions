import { stat, readFile, writeFile, copyFile, rename } from "fs/promises";
import { getPreferenceValues, environment, showToast, Toast } from "@raycast/api";
import { getIncludedGroupLibraries } from "./groupLibraries";
import { createHash } from "crypto";
import type { LibraryRef } from "./library";
import { USER_LIBRARY_NAME } from "./library";
import type { CollectionRef } from "./collections";
import { collectionId } from "./collections";
import * as utils from "./utils";
import { resolveHome } from "./paths";
export { resolveHome };
import { existsSync, readFileSync, rmSync } from "fs";
import { execFileSync } from "child_process";
import { rankResults } from "./search";
import { loadInteractions } from "./interactions";
import initSqlJs, { Database as SqlJsDatabase } from "sql.js";
import path = require("path");

// citekey is populated (and thus searchable) when the user either exports
// BibTeX or explicitly opts into bibtex-key search.
function bibtexEnabled(p: Preferences): boolean {
  return !!(p.use_bibtex || p.bibtex_search);
}

export interface RefData {
  id?: number;
  added?: Date;
  modified?: Date;
  key?: string;
  library?: number;
  // "user" for the personal library, "group" for a group library. Absent in
  // caches built before group-library support (treated as personal).
  libraryType?: "user" | "group";
  // Online group id (groups.groupID), used to build zotero:// URIs for group
  // items. Only present for group-library items.
  groupID?: number;
  // Human-readable library name ("My Library" or the group's name).
  libraryName?: string;
  type?: string;
  citekey?: string;
  tags?: string[];
  notes?: string[];
  attachment?: Attachment;
  // All pdf attachments of the reference, primary (oldest) first. Absent in
  // caches built before multi-attachment support.
  attachments?: Attachment[];
  // Human-readable collection names (for display).
  collection?: string[];
  // Library-qualified collection ids (`collectionId(library, key)`), used for
  // filtering. Distinct collections that share a name or a bare key across
  // libraries stay independent.
  collectionKeys?: string[];
  [key: string]: any;
}

export interface Attachment {
  key: string;
  path: string;
  title: string;
  url: string;
}

const INVALID_TYPES_SQL = `
SELECT itemTypes.itemTypeID as tid,
       itemTypes.typeName as name
    FROM itemTypes
WHERE itemTypes.typeName IN ('artwork', 'attachment', 'audioRecording', 'bill', 'computerProgram', 'dictionaryEntry', 'email', 'film', 'forumPost', 'hearing', 'instantMessage', 'interview', 'map', 'note', 'podcast', 'radioBroadcast', 'statute', 'tvBroadcast', 'videoRecording', 'annotation')
`;

const ITEMS_SQL = `
SELECT  items.itemID AS id,
        items.dateAdded AS added,
        items.dateModified AS modified,
        items.key AS key,
        items.libraryID AS library,
        itemTypes.typeName AS type
    FROM items
    LEFT JOIN itemTypes
        ON items.itemTypeID = itemTypes.itemTypeID
    LEFT JOIN deletedItems
        ON items.itemID = deletedItems.itemID
-- Ignore notes and attachments
WHERE items.itemTypeID not IN ?
AND deletedItems.dateDeleted IS NULL
-- Skip items of subscribed RSS feeds
AND items.libraryID NOT IN (SELECT libraryID FROM libraries WHERE type = 'feed')
`;

const TAGS_SQL = `
SELECT tags.name AS name
    FROM tags
    LEFT JOIN itemTags
        ON tags.tagID = itemTags.tagID
WHERE itemTags.itemID = :id
`;

const BIBTEX_SQL = `
SELECT citationkey.citationKey AS citekey
    FROM citationkey
WHERE citationkey.itemKey = :key
AND citationkey.libraryID = :lib
`;

const BIBTEX_SQL_OLD = `
SELECT citekeys.citekey AS citekey
    FROM citekeys
WHERE citekeys.itemKey = :key
AND citekeys.libraryID = :lib
`;

const METADATA_SQL = `
SELECT  fields.fieldName AS name,
        itemDataValues.value AS value
    FROM itemData
    LEFT JOIN fields
        ON itemData.fieldID = fields.fieldID
    LEFT JOIN itemDataValues
        ON itemData.valueID = itemDataValues.valueID
WHERE itemData.itemID = :id
`;

const ATTACHMENTS_SQL = `
SELECT
    items.key AS key,
    itemAttachments.path AS path,
    (SELECT  itemDataValues.value
        FROM itemData
        LEFT JOIN fields
            ON itemData.fieldID = fields.fieldID
        LEFT JOIN itemDataValues
            ON itemData.valueID = itemDataValues.valueID
    WHERE itemData.itemID = items.itemID AND fields.fieldName = 'title')
    title,
    (SELECT  itemDataValues.value
        FROM itemData
        LEFT JOIN fields
            ON itemData.fieldID = fields.fieldID
        LEFT JOIN itemDataValues
            ON itemData.valueID = itemDataValues.valueID
    WHERE itemData.itemID = items.itemID AND fields.fieldName = 'url')
    url
FROM itemAttachments
    LEFT JOIN items
        ON itemAttachments.itemID = items.itemID
WHERE itemAttachments.parentItemID = :id
AND itemAttachments.contentType = 'application/pdf'
ORDER BY items.dateAdded ASC
`;

const CREATORS_SQL = `
SELECT  creators.firstName AS given,
        creators.lastName AS family,
        itemCreators.orderIndex AS "index",
        creatorTypes.creatorType AS "type"
    FROM creators
    LEFT JOIN itemCreators
        ON creators.creatorID = itemCreators.creatorID
    LEFT JOIN creatorTypes
        ON itemCreators.creatorTypeID = creatorTypes.creatorTypeID
WHERE itemCreators.itemID = :id
ORDER BY "index" ASC
`;

const ALL_COLLECTIONS_SQL = `
SELECT  collections.collectionName AS name,
        collections.key AS key,
        collections.libraryID AS library
    FROM collections
`;

const LIBRARIES_SQL = `
SELECT  libraries.libraryID AS id,
        libraries.type AS type,
        groups.groupID AS groupID,
        groups.name AS name
    FROM libraries
    LEFT JOIN groups
        ON libraries.libraryID = groups.libraryID
WHERE libraries.type <> 'feed'
`;

const COLLECTIONS_SQL = `
SELECT  collections.collectionName AS name,
        collections.key AS key,
        collections.libraryID AS library
    FROM collections
    LEFT JOIN collectionItems
        ON collections.collectionID = collectionItems.collectionID
WHERE collectionItems.itemID = :id
`;

const NOTES_SQL = `
SELECT itemNotes.note AS note
  FROM itemNotes
WHERE itemNotes.parentItemID = :id
`;

const cachePath = utils.cachePath("zotero.json");
const CACHE_VERSION = 9;

function stripNoteHtml(note?: string): string {
  if (!note) {
    return "";
  }
  return note
    .replace(/<br\s*\/?>(\n)?/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Only the tables the queries above touch. A full Zotero database is dominated
// by the full-text search index (fulltextItemWords and its indexes can be
// hundreds of MB), which we never query. sql.js has to hold the entire file in
// the WASM heap, so loading the whole database blows the Raycast worker memory
// limit on large libraries ("Worker terminated due to reaching memory limit:
// JS heap out of memory"). Copying just these tables into a slim database keeps
// the in-memory footprint to a few MB. See issue #29250.
//
// Subscribed RSS feeds live in the same database as libraries of type 'feed',
// and can hold hundreds of thousands of items, which on their own push the slim
// copy past the memory limit. They are not references, so only rows of personal
// and group libraries are copied. Tables are listed in dependency order: each
// filter only reads tables copied before it. See issue #34222.
const ITEMS_ONLY = 'WHERE itemID IN (SELECT itemID FROM main."items")';
const SLIM_TABLES: [string, string][] = [
  ["itemTypes", ""],
  ["libraries", "WHERE type <> 'feed'"],
  ["groups", ""],
  ["items", 'WHERE libraryID IN (SELECT libraryID FROM main."libraries")'],
  ["deletedItems", ITEMS_ONLY],
  ["itemTags", ITEMS_ONLY],
  ["tags", 'WHERE tagID IN (SELECT tagID FROM main."itemTags")'],
  ["itemData", ITEMS_ONLY],
  ["fields", ""],
  ["itemDataValues", 'WHERE valueID IN (SELECT valueID FROM main."itemData")'],
  ["itemAttachments", ITEMS_ONLY],
  ["itemCreators", ITEMS_ONLY],
  ["creators", 'WHERE creatorID IN (SELECT creatorID FROM main."itemCreators")'],
  ["creatorTypes", ""],
  ["collections", 'WHERE libraryID IN (SELECT libraryID FROM main."libraries")'],
  ["collectionItems", ITEMS_ONLY],
  ["itemNotes", ITEMS_ONLY],
];

// CREATE TABLE ... AS SELECT copies rows but not indexes, so re-create the
// indexes the per-item queries in getData() filter/join on. Without them sql.js
// falls back to full table scans on every one of the thousands of per-item
// lookups, which is both extremely slow and (in sql.js) very memory-hungry —
// worse than the original problem.
const SLIM_INDEXES = [
  "CREATE INDEX ix_items_id ON items(itemID)",
  "CREATE INDEX ix_deletedItems_id ON deletedItems(itemID)",
  "CREATE INDEX ix_itemTags_item ON itemTags(itemID)",
  "CREATE INDEX ix_tags_id ON tags(tagID)",
  "CREATE INDEX ix_itemData_item ON itemData(itemID)",
  "CREATE INDEX ix_fields_id ON fields(fieldID)",
  "CREATE INDEX ix_itemDataValues_id ON itemDataValues(valueID)",
  "CREATE INDEX ix_itemAttachments_parent ON itemAttachments(parentItemID)",
  "CREATE INDEX ix_itemCreators_item ON itemCreators(itemID)",
  "CREATE INDEX ix_creators_id ON creators(creatorID)",
  "CREATE INDEX ix_creatorTypes_id ON creatorTypes(creatorTypeID)",
  "CREATE INDEX ix_collectionItems_item ON collectionItems(itemID)",
  "CREATE INDEX ix_collections_id ON collections(collectionID)",
  "CREATE INDEX ix_itemNotes_parent ON itemNotes(parentItemID)",
];

// Build a slim database at `slimPath` containing only SLIM_TABLES (plus the
// indexes above) copied from `sourcePath`, using the macOS system sqlite3
// binary. Returns the slim database bytes, or null if the slimming failed (e.g.
// sqlite3 missing) so the caller can fall back. Both paths are extension-owned
// (never user-controlled), so the single-quote escaping below is only
// defence-in-depth.
export function buildSlimDb(sourcePath: string, slimPath: string, includeUserID = false): Buffer | null {
  try {
    const script = [
      `ATTACH '${sourcePath.replace(/'/g, "''")}' AS src;`,
      ...SLIM_TABLES.map(([t, where]) => `CREATE TABLE "${t}" AS SELECT * FROM src."${t}" ${where};`),
      ...(includeUserID
        ? [
            "CREATE TABLE settings AS SELECT setting, key, value FROM src.settings WHERE setting='account' AND key='userID';",
          ]
        : []),
      ...SLIM_INDEXES.map((s) => `${s};`),
    ].join("\n");
    execFileSync("/usr/bin/sqlite3", [slimPath, script], { timeout: 30000 });
    return readFileSync(slimPath);
  } catch {
    return null;
  }
}

// Monotonic counter so overlapping openDb() calls (e.g. getData and
// getCollections during startup) never share a temp path.
let dbSeq = 0;

// Serialise openDb() so concurrent callers (getCollections + per-keystroke
// searches) never each hold a full database copy in memory at the same time.
// Each ~471 MB library copied + loaded in parallel is what pushes the Raycast
// worker over its memory limit; running them one at a time caps the footprint.
let openChain: Promise<unknown> = Promise.resolve();
function openDb(includeUserID = false): Promise<SqlJsDatabase> {
  const run = openChain.then(() => openDbImpl(includeUserID));
  openChain = run.catch(() => undefined);
  return run;
}

async function openDbImpl(includeUserID: boolean): Promise<SqlJsDatabase> {
  const preferences: Preferences = getPreferenceValues();
  const f_path = resolveHome(preferences.zotero_path);

  // Work on private, per-call copies inside the extension's support directory.
  // The paths are ours (not user-controlled) and unique per invocation, so
  // concurrent opens can't clobber each other's files, and nothing is left on
  // disk once we return.
  const base = path.join(utils.supportPath, `zotero-${process.pid}-${dbSeq++}`);
  const copyPath = base + ".sqlite";
  const slimPath = base + ".slim";
  const tempFiles = [copyPath, copyPath + "-wal", copyPath + "-shm", slimPath];

  try {
    // Copy the main database file to an unlocked location.
    await copyFile(f_path, copyPath);

    const wasmBinary = readFileSync(path.join(environment.assetsPath, "sql-wasm.wasm"));
    const SQL = await initSqlJs({ wasmBinary });

    // Prefer the slim copy; fall back to the full database if slimming failed.
    const slim = buildSlimDb(copyPath, slimPath, includeUserID);
    return new SQL.Database(slim ?? readFileSync(copyPath));
  } finally {
    // The temp files are only needed while we read them into memory above.
    for (const p of tempFiles) {
      rmSync(p, { force: true });
    }
  }
}

async function getBibtexKey(key: string, library: string): Promise<string> {
  const bibtexDb = await openBibtexDb();
  if (!bibtexDb) {
    return "";
  }
  const [db, isBBTUpdated] = bibtexDb;
  const st = db.prepare(isBBTUpdated ? BIBTEX_SQL : BIBTEX_SQL_OLD);
  st.bind({ ":key": key, ":lib": library });
  st.step();
  const res = st.getAsObject();
  st.free();
  db.close();

  if (res && res.citekey) {
    return res.citekey as string;
  } else {
    return "";
  }
}

async function openBibtexDb(): Promise<[SqlJsDatabase, boolean] | null> {
  const preferences: Preferences = getPreferenceValues();
  const f_path = resolveHome(preferences.zotero_path);
  const newPath = f_path.replace("zotero.sqlite", "better-bibtex.sqlite");
  const migratedPath = f_path.replace("zotero.sqlite", "better-bibtex.migrated");
  const oldPath = f_path.replace("zotero.sqlite", "better-bibtex-search.sqlite");

  let dbPath: string;
  let isBBTUpdated: boolean;

  if (existsSync(newPath)) {
    dbPath = newPath;
    isBBTUpdated = true;
  } else if (existsSync(migratedPath)) {
    // Zotero 7+ renames better-bibtex.sqlite to better-bibtex.migrated
    dbPath = migratedPath;
    isBBTUpdated = true;
  } else if (existsSync(oldPath)) {
    dbPath = oldPath;
    isBBTUpdated = false;
  } else {
    return null;
  }

  const wasmBinary = readFileSync(path.join(environment.assetsPath, "sql-wasm.wasm"));
  const SQL = await initSqlJs({ wasmBinary });
  const db = readFileSync(dbPath);
  return [new SQL.Database(db), isBBTUpdated];
}

// Read every library (personal + groups) from an open database into a map keyed
// by local libraryID.
function readLibraries(db: SqlJsDatabase): Map<number, LibraryRef> {
  const map = new Map<number, LibraryRef>();
  const st = db.prepare(LIBRARIES_SQL);
  while (st.step()) {
    const row = st.getAsObject();
    const id = row.id as number;
    const isGroup = row.type === "group";
    map.set(id, {
      id,
      type: isGroup ? "group" : "user",
      name: isGroup ? (row.name as string) ?? `Group ${row.groupID ?? id}` : USER_LIBRARY_NAME,
      groupID: isGroup ? (row.groupID as number) : undefined,
    });
  }
  st.free();
  return map;
}

// All libraries (personal + groups) in the database. Used by the UI to offer the
// group libraries the user can opt into searching.
export async function getLibraryContext() {
  const preferences = getPreferenceValues<Preferences>();
  const db = await openDb(preferences.recent_papers);
  try {
    const libraries = [...readLibraries(db).values()];
    let account: string | undefined;
    if (preferences.recent_papers) {
      // Only Search Database can detect a replacement database or account at the same path.
      try {
        const user = db.exec("SELECT value FROM settings WHERE setting='account' AND key='userID'")[0]?.values[0][0];
        const { dev, ino, birthtimeMs } = await stat(resolveHome(preferences.zotero_path));
        account = createHash("sha256")
          .update(JSON.stringify([dev, ino, birthtimeMs, user]))
          .digest("hex");
      } catch {
        // If identification fails, search still works and the recorder discards the previous snapshot.
        console.warn("Could not identify the library for Recent Papers");
      }
    }
    return { libraries, account };
  } finally {
    db.close();
  }
}

export const getCollections = async (): Promise<CollectionRef[]> => {
  const db = await openDb();
  const st = db.prepare(ALL_COLLECTIONS_SQL);
  const cols: CollectionRef[] = [];
  while (st.step()) {
    const r = st.getAsObject();
    cols.push({ key: r.key as string, name: r.name as string, library: r.library as number });
  }
  st.free();
  db.close();
  return cols;
};

// Dedupe concurrent getData() calls. With a cold cache, fast typing fires
// several searchResources() → getData() in parallel; without this each one
// builds its own multi-thousand-row array (and opens its own database),
// multiplying peak memory. Concurrent callers now share a single build.
let getDataInflight: Promise<RefData[]> | null = null;
// Shared across searchResources() invocations so a burst of concurrent searches
// rebuilds (and writes) the cache exactly once. Declared at module scope because
// updateCache() is defined inside searchResources().
let updateCacheInflight: Promise<RefData[]> | null = null;

function getData(): Promise<RefData[]> {
  if (getDataInflight) {
    return getDataInflight;
  }
  getDataInflight = getDataImpl().finally(() => {
    getDataInflight = null;
  });
  return getDataInflight;
}

async function getDataImpl(): Promise<RefData[]> {
  const db = await openDb();
  const preferences: Preferences = getPreferenceValues();
  const libraries = readLibraries(db);

  const st = db.prepare(INVALID_TYPES_SQL);
  const invalid_ids = [];
  while (st.step()) {
    const row = st.getAsObject();
    invalid_ids.push(row.tid);
  }
  st.free();
  const iids = "( " + invalid_ids.join(", ") + " )";

  const st1 = db.prepare(ITEMS_SQL.replace("?", iids));

  const rows = [];
  while (st1.step()) {
    const row = st1.getAsObject();
    const st2 = db.prepare(TAGS_SQL);
    st2.bind({ ":id": row.id });

    const v = [];
    while (st2.step()) {
      v.push(st2.getAsObject().name);
    }
    st2.free();
    if (v.length > 0) {
      row.tags = v;
    }

    const st3 = db.prepare(METADATA_SQL);
    st3.bind({ ":id": row.id });

    const mds = [];
    while (st3.step()) {
      mds.push(st3.getAsObject());
    }
    st3.free();

    if (mds) {
      for (const md of mds) {
        row[md.name] = md.value;
      }
    }

    const st4 = db.prepare(ATTACHMENTS_SQL);
    st4.bind({ ":id": row.id });

    const atts: Attachment[] = [];
    while (st4.step()) {
      const at = st4.getAsObject() as unknown as Attachment;
      if (at.key) {
        atts.push(at);
      }
    }
    st4.free();
    if (atts.length > 0) {
      row.attachment = atts[0];
      row.attachments = atts;
    }

    const stNotes = db.prepare(NOTES_SQL);
    stNotes.bind({ ":id": row.id });

    const notes = [];
    while (stNotes.step()) {
      const note = stripNoteHtml(stNotes.getAsObject().note as string);
      if (note) {
        notes.push(note);
      }
    }
    stNotes.free();

    if (notes.length > 0) {
      row.notes = notes;
    }

    const st5 = db.prepare(CREATORS_SQL);
    st5.bind({ ":id": row.id });

    const cts = [];
    while (st5.step()) {
      const temp_data = st5.getAsObject();
      cts.push(`${temp_data.given} ${temp_data.family}`);
    }
    st5.free();

    if (cts.length > 0) {
      row.creators = cts;
    }

    const st6 = db.prepare(COLLECTIONS_SQL);
    st6.bind({ ":id": row.id });

    const cltNames = [];
    const cltKeys = [];
    while (st6.step()) {
      const o = st6.getAsObject();
      cltNames.push(o.name);
      // Qualify by libraryID so collections sharing a key across libraries stay
      // distinct (see collectionId).
      cltKeys.push(collectionId(o.library as number, o.key as string));
    }

    st6.free();

    if (cltNames.length > 0) {
      row.collection = cltNames;
      row.collectionKeys = cltKeys;
    }

    if (bibtexEnabled(preferences)) {
      row.citekey = row.citationKey || (await getBibtexKey(row.key, row.library));
    }

    const lib = libraries.get(row.library as number);
    if (lib) {
      row.libraryType = lib.type;
      row.libraryName = lib.name;
      if (lib.groupID != null) {
        row.groupID = lib.groupID;
      }
    }

    rows.push(row);
  }

  st1.free();
  db.close();

  return rows;
}

// Cap how many results are rendered at once. Raycast renders every List item
// with a full detail markdown and ~15-20 actions; rendering the whole library
// (empty query) or a broad-query result of hundreds/thousands grows the
// command worker's native render memory until it is killed ("Worker terminated
// due to reaching memory limit: JS heap out of memory") on large libraries.
// 100 is far more than a user scans and keeps the render footprint bounded.
export const MAX_RENDER_RESULTS = 100;

export const searchResources = async (q: string, collection?: string, account?: string): Promise<RefData[]> => {
  const preferences: Preferences = getPreferenceValues();

  async function updateCache(): Promise<RefData[]> {
    // Dedupe concurrent rebuilds: a burst of cold-cache searches must not each
    // stringify the whole dataset and write the cache file in parallel —
    // interleaved writes to the same path can leave a truncated/0-byte cache,
    // which then fails to parse and triggers an endless rebuild loop.
    if (updateCacheInflight) {
      return updateCacheInflight;
    }
    updateCacheInflight = (async () => {
      const data = await getData();
      const fData = {
        version: CACHE_VERSION,
        account,
        zotero_path: preferences.zotero_path,
        use_bibtex: preferences.use_bibtex,
        bibtex_search: preferences.bibtex_search,
        data: data,
      };
      try {
        // Write to a temp file and rename so the cache is updated atomically.
        const tmp = `${cachePath}.tmp`;
        await writeFile(tmp, JSON.stringify(fData));
        await rename(tmp, cachePath);
      } catch (err) {
        console.error("Failed to write installed cache:", err);
      }
      return data;
    })().finally(() => {
      updateCacheInflight = null;
    });
    return updateCacheInflight;
  }

  async function mtime(path: string): Promise<Date> {
    return (await stat(path)).mtime;
  }

  async function readCache(): Promise<RefData[]> {
    const cacheTime = await mtime(cachePath);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - cacheTime.getTime());

    if (diffTime < 60000 * Number(preferences.cache_period)) {
      // A replacement database can have an older mtime. When Recent Papers is enabled,
      // only reuse results from the database and account identified at command startup.
      const sourceTime = await mtime(resolveHome(preferences.zotero_path));
      if (sourceTime < cacheTime) {
        const cacheBuffer = await readFile(cachePath);
        const fData = JSON.parse(cacheBuffer.toString());
        if (
          fData.version === CACHE_VERSION &&
          (!preferences.recent_papers || (account && fData.account === account)) &&
          fData.zotero_path === preferences.zotero_path &&
          fData.use_bibtex === preferences.use_bibtex &&
          fData.bibtex_search === preferences.bibtex_search
        ) {
          return fData.data;
        } else {
          throw "Invalid cache";
        }
      } else {
        throw "Invalid cache";
      }
    } else {
      throw "Invalid cache";
    }
  }

  let ret = [];
  try {
    ret = await readCache();
  } catch {
    try {
      ret = await updateCache();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to read Zotero database",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (ret.length < 1) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Data found in referred sqlite db!",
      message: "Please update preferences or fill some references to your zotero app!",
    });
    return ret;
  }

  // Collection scoping happens here (before the render cap) so choosing a
  // collection narrows the whole library, not just the first MAX_RENDER_RESULTS
  // rows a broad query already surfaced.
  const collections = collection && collection !== "All" ? [collection] : undefined;

  // Library scoping: always search the personal library; add only the group
  // libraries the user opted into. This is what keeps a paper shared to a group
  // from double-listing by default.
  const includedGroups = new Set(await getIncludedGroupLibraries());
  const allowedLibraries = new Set<number>();
  for (const it of ret) {
    if (it.library == null) continue;
    if (it.libraryType !== "group" || includedGroups.has(it.library)) {
      allowedLibraries.add(it.library);
    }
  }

  return rankResults(ret, q, {
    bibtexSearch: !!preferences.bibtex_search,
    collections,
    libraries: [...allowedLibraries],
    limit: MAX_RENDER_RESULTS,
    interactions: preferences.order_by_opens ? await loadInteractions() : undefined,
  });
};
