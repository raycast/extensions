import { runAppleScript } from "@raycast/utils";
import { execFileSync } from "child_process";
import { homedir } from "os";
import { join } from "path";
import { pathToFileURL } from "url";

export interface Replacement {
  dbPK: number;
  phrase: string;
  replacement: string;
}

export type Change = Omit<Replacement, "dbPK"> & { previous?: Replacement };

const DB_PATH = join(homedir(), "Library/KeyboardServices/TextReplacements.db");
const WRITE_URI = `${pathToFileURL(DB_PATH).href}?mode=rw`;
// A user's SQLite startup script can override -bail and allow a partial commit.
const SQLITE_ARGS = ["-batch", "-init", "/dev/null"];
const ACTIVE = "(ZWASDELETED = 0 OR ZWASDELETED IS NULL)";

// JSON preserves line endings when the SQLite CLI reads statements from stdin.
function sqlJson(value: Replacement | Change[]) {
  return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
}

export function loadReplacements(): Replacement[] {
  // Raycast's SQL helpers can fall back to a copy without the WAL. Both review and
  // preference refresh need the live database, including recently committed rows.
  const output = execFileSync(
    "/usr/bin/sqlite3",
    [
      ...SQLITE_ARGS,
      "-readonly",
      "-json",
      DB_PATH,
      `SELECT Z_PK AS dbPK, ZSHORTCUT AS phrase, COALESCE(ZPHRASE, '') AS replacement
       FROM ZTEXTREPLACEMENTENTRY WHERE ${ACTIVE} AND ZSHORTCUT != '' ORDER BY ZSHORTCUT;`,
    ],
    { encoding: "utf8", timeout: 5000, maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(output.trim() || "[]");
}

export function saveReplacements(changes: Change[]) {
  if (!changes.length) return;
  // The SQL helpers open databases read-only. This transaction needs a writable
  // connection and stdin so large batches stay out of process arguments.
  const input = sqlJson(changes);
  // Core Data counts seconds from January 1, 2001.
  const timestamp = Date.now() / 1000 - 978307200;
  const script = `
PRAGMA temp_store = MEMORY;
BEGIN IMMEDIATE;
CREATE TEMP TABLE pending (shortcut TEXT PRIMARY KEY, expansion TEXT NOT NULL, pk INTEGER, oldShortcut TEXT, oldText TEXT);
INSERT INTO pending SELECT json_extract(value, '$.phrase'), json_extract(value, '$.replacement'),
  json_extract(value, '$.previous.dbPK'), json_extract(value, '$.previous.phrase'),
  json_extract(value, '$.previous.replacement') FROM json_each(${input});

-- A stale preview or a newly occupied shortcut must abort the whole transaction.
CREATE TEMP TABLE guards (ok INTEGER NOT NULL, CONSTRAINT review_again CHECK (ok = 1));
INSERT INTO guards SELECT NOT EXISTS (
  SELECT 1 FROM pending p JOIN ZTEXTREPLACEMENTENTRY ON ZSHORTCUT = p.shortcut
  WHERE ${ACTIVE} AND Z_PK IS NOT p.pk
);
INSERT INTO guards SELECT NOT EXISTS (
  SELECT 1 FROM pending p WHERE p.pk IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ZTEXTREPLACEMENTENTRY WHERE Z_PK = p.pk AND ${ACTIVE}
      AND ZSHORTCUT = p.oldShortcut AND COALESCE(ZPHRASE, '') = p.oldText
  )
);

UPDATE ZTEXTREPLACEMENTENTRY SET ZSHORTCUT = p.shortcut, ZPHRASE = p.expansion,
  Z_OPT = Z_OPT + 1, ZNEEDSSAVETOCLOUD = 1, ZTIMESTAMP = ${timestamp}
FROM pending p WHERE Z_PK = p.pk;
INSERT INTO guards SELECT changes() = COUNT(pk) FROM pending;

-- Core Data allocates IDs from Z_PRIMARYKEY, including when the entries table is empty.
UPDATE Z_PRIMARYKEY SET Z_MAX = MAX(COALESCE(Z_MAX, 0), COALESCE((SELECT MAX(Z_PK) FROM ZTEXTREPLACEMENTENTRY), 0))
WHERE Z_NAME = 'TextReplacementEntry';
INSERT INTO guards VALUES (changes() = 1);
INSERT INTO ZTEXTREPLACEMENTENTRY
  (Z_PK, Z_ENT, Z_OPT, ZNEEDSSAVETOCLOUD, ZWASDELETED, ZTIMESTAMP, ZPHRASE, ZSHORTCUT, ZUNIQUENAME)
SELECT Z_MAX + ROW_NUMBER() OVER (), Z_ENT, 1, 1, 0, ${timestamp},
  expansion, shortcut, lower(hex(randomblob(16)))
FROM pending CROSS JOIN Z_PRIMARYKEY WHERE pk IS NULL AND Z_NAME = 'TextReplacementEntry';
INSERT INTO guards SELECT changes() = COUNT(*) FROM pending WHERE pk IS NULL;
UPDATE Z_PRIMARYKEY SET Z_MAX = Z_MAX + (SELECT COUNT(*) FROM pending WHERE pk IS NULL)
WHERE Z_NAME = 'TextReplacementEntry';
COMMIT;`;
  try {
    // With -bail an error closes the connection before COMMIT, rolling back all changes.
    execFileSync("/usr/bin/sqlite3", [...SQLITE_ARGS, "-bail", WRITE_URI], {
      input: script,
      timeout: 10000,
      stdio: "pipe",
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("review_again")) {
      throw new Error("A shortcut already exists or has changed. Check the latest replacements and try again.");
    }
    throw new Error("Could not save text replacements. Check access to the macOS keyboard database and try again.");
  }
}

export function deleteReplacement(item: Replacement): void {
  const input = `WITH target AS (SELECT ${sqlJson(item)} AS original)
    UPDATE ZTEXTREPLACEMENTENTRY SET ZWASDELETED=1, ZNEEDSSAVETOCLOUD=1, Z_OPT=Z_OPT+1
    FROM target WHERE ${ACTIVE} AND Z_PK = json_extract(original, '$.dbPK')
      AND ZSHORTCUT = json_extract(original, '$.phrase')
      AND COALESCE(ZPHRASE, '') = json_extract(original, '$.replacement');
    SELECT changes();`;
  const count = execFileSync("/usr/bin/sqlite3", [...SQLITE_ARGS, "-bail", WRITE_URI], {
    input,
    encoding: "utf8",
    timeout: 5000,
    stdio: "pipe",
  });
  if (count.trim() !== "1") throw new Error("The replacement has changed. Check the latest text and try again.");
}

export async function notifySystem(): Promise<void> {
  const items = loadReplacements().map(({ phrase, replacement }) => ({ replace: phrase, with: replacement }));
  // runAppleScript sends its script through stdin. Only base64 characters enter
  // the string literal, and the replacement list never appears in argv.
  const encoded = Buffer.from(JSON.stringify(items), "utf8").toString("base64");
  const script = `
    ObjC.import("CoreFoundation");
    const data = $.NSData.alloc.initWithBase64EncodedStringOptions("${encoded}", 0);
    const items = $.NSJSONSerialization.JSONObjectWithDataOptionsError(data, 0, null);
    if (!items) throw Error("Invalid replacements");
    const app = $.kCFPreferencesAnyApplication, user = $.kCFPreferencesCurrentUser, host = $.kCFPreferencesAnyHost;
    $.CFPreferencesSetValue($("NSUserReplacementItems"), items, app, user, host);
    if (!$.CFPreferencesSynchronize(app, user, host)) throw Error("Could not refresh preferences");
  `;
  await runAppleScript(script, { language: "JavaScript", timeout: 5000 });
  try {
    execFileSync("/usr/bin/sqlite3", [...SQLITE_ARGS, WRITE_URI, "PRAGMA wal_checkpoint(PASSIVE);"], { timeout: 3000 });
  } catch {
    // The checkpoint is best effort.
  }
}
