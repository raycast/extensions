import { execFile } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Bookmark } from "./bookmarks";
import type { Chapter, Publication } from "./publications";

const execute = promisify(execFile);
const MAX_CACHE_BYTES = 8 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 12;
const cache = new Map<string, { fingerprint: string; rows: unknown[]; bytes: number }>();
let cacheBytes = 0;
let cacheGeneration = 0;

export class LibraryError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "LibraryError";
  }
}

export function isCancellation(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === "AbortError" || (error as NodeJS.ErrnoException).code === "ABORT_ERR")
  );
}

export function clearLibraryCache(): void {
  cache.clear();
  cacheBytes = 0;
  cacheGeneration++;
}

export function cacheStats() {
  return { entries: cache.size, bytes: cacheBytes };
}

function filesystemError(error: unknown, context: string): LibraryError {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "EACCES" || code === "EPERM") {
    return new LibraryError(
      "permission",
      `${context}: macOS denied access. Check Raycast permissions and the selected container.`,
    );
  }
  if (code === "ENOENT")
    return new LibraryError(
      "missing",
      `${context}: the file or folder is missing. Refresh after downloading it in JW Library.`,
    );
  return new LibraryError("filesystem", `${context}: the local data could not be read. Refresh and try again.`);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw filesystemError(error, "JW Library data");
  }
}

async function fingerprint(path: string): Promise<string> {
  try {
    const files = await Promise.all(
      [path, `${path}-wal`, `${path}-journal`].map(async (file, index) => {
        try {
          const info = await stat(file);
          return `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
        } catch (error) {
          if (index > 0 && (error as NodeJS.ErrnoException).code === "ENOENT") return "absent";
          throw error;
        }
      }),
    );
    return files.join("|");
  } catch (error) {
    throw filesystemError(error, "JW Library database");
  }
}

export type QueryOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
  busyTimeoutMs?: number;
  maxBufferBytes?: number;
};

export async function queryDatabase<T>(path: string, sql: string, options: QueryOptions = {}): Promise<T[]> {
  // Intentionally retain the process adapter: @raycast/utils 2.3.3 executeSQL
  // has no public AbortSignal, timeout, or output-limit options. Its busy-DB
  // fallback also persists a copy of the database. Publication and bookmark
  // reads must remain cancellable, bounded, and leave no personal DB copies.
  options.signal?.throwIfAborted();
  const version = await fingerprint(path);
  options.signal?.throwIfAborted();
  const key = `${path}\0${sql}`;
  const cached = cache.get(key);
  if (cached?.fingerprint === version) {
    cache.delete(key);
    cache.set(key, cached);
    return cached.rows as T[];
  }
  if (cached) {
    cacheBytes -= cached.bytes;
    cache.delete(key);
  }
  const generation = cacheGeneration;
  let raw: string;
  try {
    const result = await execute(
      "/usr/bin/sqlite3",
      ["-readonly", "-json", "-cmd", `.timeout ${options.busyTimeoutMs ?? 750}`, path, sql],
      {
        encoding: "utf8",
        signal: options.signal,
        timeout: options.timeoutMs ?? 4000,
        maxBuffer: options.maxBufferBytes ?? 16 * 1024 * 1024,
      },
    );
    raw = result.stdout;
  } catch (error) {
    if (isCancellation(error)) throw error;
    const failure = error as Error & { stderr?: string; code?: string; killed?: boolean };
    const message = failure.stderr ?? "";
    if (failure.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
      throw new LibraryError(
        "too-large",
        "This database returned too much data. Try a smaller publication or refresh after updating JW Library.",
      );
    if (failure.killed)
      throw new LibraryError(
        "timeout",
        "Reading JW Library timed out. Close any backup or restore operation, then retry.",
      );
    if (failure.code === "ENOENT")
      throw new LibraryError("sqlite", "The macOS SQLite tool is unavailable at /usr/bin/sqlite3.");
    if (/locked|busy/i.test(message))
      throw new LibraryError(
        "busy",
        "JW Library's database is busy. Wait for its current operation to finish, then retry.",
      );
    if (/no such (table|column|function)/i.test(message))
      throw new LibraryError(
        "schema",
        "This JW Library database format is not supported. Include the app version when reporting the problem.",
      );
    if (/malformed|not a database/i.test(message))
      throw new LibraryError(
        "invalid-data",
        "JW Library's database could not be read. Check that the publication opens in JW Library, then refresh.",
      );
    throw new LibraryError(
      "unavailable",
      "The database could not be opened. Open JW Library to finish preparing it, then refresh. If the problem persists, check macOS permissions and the selected container.",
    );
  }
  options.signal?.throwIfAborted();
  let rows: T[];
  try {
    const value: unknown = JSON.parse(raw.trim() || "[]");
    if (!Array.isArray(value)) throw new Error("Expected rows");
    rows = value as T[];
  } catch {
    throw new LibraryError("invalid-data", "SQLite returned an unexpected response. Refresh and try again.");
  }
  const bytes = Buffer.byteLength(raw);
  if (generation === cacheGeneration && bytes <= MAX_CACHE_BYTES) {
    while (cache.size >= MAX_CACHE_ENTRIES || cacheBytes + bytes > MAX_CACHE_BYTES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cacheBytes -= cache.get(oldest)!.bytes;
      cache.delete(oldest);
    }
    // Another request may have completed while this query was in flight.
    const previous = cache.get(key);
    if (previous) cacheBytes -= previous.bytes;
    cache.set(key, { fingerprint: version, rows, bytes });
    cacheBytes += bytes;
  }
  return rows;
}

async function mapLimited<T, R>(values: T[], task: (value: T) => Promise<R>): Promise<R[]> {
  const output: R[] = new Array(values.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, values.length) }, async () => {
      while (next < values.length) {
        const index = next++;
        output[index] = await task(values[index]);
      }
    }),
  );
  return output;
}

function dataPath(container: string) {
  return join(container, "Data", "Library", "Application Support", "org.jw.jwlibrary", "data");
}

export async function discoverContainer(
  containerUuid?: string,
  root = join(homedir(), "Library", "Containers"),
  signal?: AbortSignal,
): Promise<string | null> {
  signal?.throwIfAborted();
  const configured = containerUuid?.trim();
  if (configured && !/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(configured))
    throw new LibraryError("configuration", "Enter only the container UUID, without slashes or a full path.");
  let names: string[];
  try {
    names = configured
      ? [configured]
      : (await readdir(root, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw filesystemError(error, "App containers");
  }
  const candidates = await mapLimited(names, async (name) => {
    signal?.throwIfAborted();
    const path = join(root, name);
    try {
      return (await exists(join(dataPath(path), "central", "central.db"))) ? path : null;
    } catch (error) {
      if (!configured && error instanceof LibraryError && error.code === "permission") return null;
      throw error;
    }
  });
  const matches = candidates.filter((path): path is string => path !== null);
  if (matches.length > 1)
    throw new LibraryError(
      "ambiguous-container",
      "Multiple JW Library databases found. Choose the Container UUID in preferences.",
    );
  if (configured && !matches.length)
    throw new LibraryError(
      "configuration",
      "No current JW Library database in the selected container. Check the UUID and open JW Library.",
    );
  return matches[0] ?? null;
}

export type Library = {
  centralDb: string | null;
  bookmarksDbPath: string | null;
  publications: Publication[];
  languages: Record<number, string>;
  warnings: string[];
};

type PublicationRow = {
  fileName: string;
  locale: string;
  title: string | null;
  label: string | null;
  image: string | null;
  lank: string;
  singleDocument: string | null;
};

async function readPublications(db: string, data: string, signal?: AbortSignal): Promise<Publication[]> {
  const rows = await queryDatabase<PublicationRow>(
    db,
    `
    SELECT sourceQualifier AS fileName, languageCode AS locale, lank, title,
      json_extract(details,'$.contextTitle.inContext') AS label,
      json_extract(details,'$.images.sqr.path') AS image, d.singleDocument
    FROM Hierarchy h LEFT JOIN (
      SELECT sourceQualifier AS file, MIN(baseIdentifier) AS singleDocument
      FROM ContentItem WHERE partitionID='jw' AND source='jwpub' AND lank LIKE 'doc-%'
      GROUP BY sourceQualifier HAVING count(*)=1
    ) d ON d.file=h.sourceQualifier
    WHERE partitionID='jw' AND source='jwpub'
      AND json_type(details,'$.jwpubMetadata')='object'`,
    { signal },
  );
  const imageDir = join(data, "partitions", "jw", "images");
  const files = new Set(
    await readdir(imageDir, { withFileTypes: true })
      .then((entries) => entries.filter((e) => e.isFile()).map((e) => e.name))
      .catch(() => []),
  );
  const pubs = new Map<string, Publication>();
  for (const row of rows) {
    if (!/^[a-zA-Z0-9_-]+\.jwpub$/.test(row.fileName)) continue;
    const folderName = row.fileName.slice(0, -6);
    const symbol = folderName.split("_")[0];
    const issue = row.lank.match(/^iss-.+-(\d{6}|\d{8})$/)?.[1];
    const stem = row.image?.replace(/(?:-\d+x\d+)?\.[a-z]+$/i, "");
    const icon = [row.image, stem && stem + "_lg.jpg", folderName + "_lg.jpg", stem && stem + "_sm.jpg"].find(
      (file) => file && files.has(file),
    );
    const name = [...new Set([row.label, row.title].filter(Boolean))].join(" – ") || folderName;
    pubs.set(folderName, {
      folderName,
      fileName: row.fileName,
      name,
      symbol,
      locale: row.locale,
      // Sequenced publications and regional supplements can share a base symbol.
      directDocument: row.lank.includes("_") ? row.singleDocument?.match(/^doc-([1-9]\d*)$/)?.[1] : undefined,
      issueId: issue ? Number(issue.padEnd(8, "0")) : undefined,
      icon: icon ? join(imageDir, icon) : undefined,
    });
  }
  return [...pubs.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function activeBookmarks(db: string, data: string, signal?: AbortSignal) {
  const [profile] = await queryDatabase<{ id: string }>(
    db,
    "SELECT json_extract(value,'$') AS id FROM AppSettings WHERE settingKey='data.userProfile'",
    { signal },
  );
  if (!profile || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(profile.id)) return null;
  const path = join(data, "partitions", "jw", "user-data", "profile-" + profile.id, "user-data.db");
  return (await exists(path)) ? path : null;
}

export async function loadLibrary(containerUuid?: string, signal?: AbortSignal, root?: string): Promise<Library> {
  const container = await discoverContainer(containerUuid, root, signal);
  if (!container) return { centralDb: null, bookmarksDbPath: null, publications: [], languages: {}, warnings: [] };
  const data = dataPath(container);
  const centralDb = join(data, "central", "central.db");
  const warnings: string[] = [];
  const [publications, rows, bookmarksDbPath] = await Promise.all([
    readPublications(centralDb, data, signal),
    queryDatabase<{ language: number; locale: string }>(
      centralDb,
      "SELECT mepsLanguageIndex AS language, languageCode AS locale FROM Language",
      { signal },
    ),
    activeBookmarks(centralDb, data, signal).catch((error) => {
      if (isCancellation(error)) throw error;
      warnings.push("Cannot read the active bookmark profile. Check Raycast permissions and refresh.");
      return null;
    }),
  ]);
  const languages: Record<number, string> = {};
  const ids = new Map<string, number>();
  for (const row of rows) {
    languages[row.language] = row.locale;
    ids.set(row.locale, row.language);
  }
  return {
    centralDb,
    bookmarksDbPath,
    publications: publications.map((pub) => ({ ...pub, language: ids.get(pub.locale!) })),
    languages,
    warnings,
  };
}

type DocumentRow = {
  documentId: number;
  identifier: string;
  class: number | null;
  title: string | null;
  label: string | null;
};

export async function queryChapters(db: string, publication: Publication, signal?: AbortSignal): Promise<Chapter[]> {
  if (!/^[a-zA-Z0-9_-]+\.jwpub$/.test(publication.fileName))
    throw new LibraryError("invalid-data", "Invalid JW Library publication identifier.");
  // ContentItem includes front matter and index entries absent from the table of contents.
  // Use one contextual label per document even when it appears under several headings.
  const rows = await queryDatabase<DocumentRow>(
    db,
    `
    SELECT c.rowid AS documentId,c.baseIdentifier AS identifier,c.title,
      CAST(json_extract(c.details,'$.mepsDocumentClass') AS INTEGER) AS class,
      (SELECT json_extract(h.details,'$.contextTitle.inContext') FROM Hierarchy h
       WHERE h.partitionID=c.partitionID AND h.languageCode=c.languageCode AND h.lank=c.lank
       AND h.source=c.source AND h.sourceQualifier=c.sourceQualifier
       ORDER BY h.isPrimary DESC,h.hierarchyID LIMIT 1) AS label
    FROM ContentItem c WHERE c.partitionID='jw' AND c.source='jwpub'
      AND c.sourceQualifier='${publication.fileName}' AND c.lank LIKE 'doc-%'
    ORDER BY c.rowid`,
    { signal },
  );
  const hasChapters = rows.some((row) => /^(?:Kapitel|Chapter|Lektion|Lesson)\s+\d+$/iu.test(row.label?.trim() ?? ""));
  return rows.map(({ documentId, identifier, title, label, class: documentClass }) => {
    const section = /^(?:Teil|Part|Abschnitt)\s+/iu.test(label?.trim() ?? "");
    const number =
      hasChapters && section
        ? null
        : label
            ?.trim()
            .match(
              /^(?:Kapitel|Chapter|Lektion|Lesson|Abschnitt|Study|Studie|Teil|Part|Thema|Frage|Question|Geschichte|Lerneinheit|Folge|Bibelbuch)\s+(\d+)$/iu,
            );
    return {
      documentId,
      mepsDocumentId: identifier.match(/^doc-([1-9]\d*)$/)?.[1] ?? null,
      title,
      chapterNumber: number ? Number(number[1]) : null,
      class: documentClass,
    };
  });
}

export async function queryBookmarks(path: string, signal?: AbortSignal): Promise<Bookmark[]> {
  return queryDatabase<Bookmark>(
    path,
    `SELECT b.BookmarkId AS bookmarkId, b.Slot AS slot,
    b.Title AS title, b.Snippet AS snippet, b.BlockType AS blockType, b.BlockIdentifier AS blockIdentifier,
    l.BookNumber AS bookNumber, l.ChapterNumber AS chapterNumber, l.DocumentId AS documentId,
    l.IssueTagNumber AS issueTagNumber, l.KeySymbol AS keySymbol, l.MepsLanguage AS mepsLanguage, l.Type AS type
    FROM Bookmark b JOIN Location l ON b.LocationId = l.LocationId
    ORDER BY l.BookNumber, l.ChapterNumber, b.PublicationLocationId, b.Slot;`,
    { signal },
  );
}
