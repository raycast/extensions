import { environment } from "@raycast/api";
import { existsSync } from "fs";
import { appendFile, mkdir, readFile, rename, writeFile } from "fs/promises";
import { join } from "path";
import { currentAccountId } from "./api";
import { Database, buildPeople, emptyDatabase, migrateDatabase, nowIso, stableHash } from "./db-model";
import { withFileLock } from "./file-lock";
import { keyOfficesById } from "./legacy-offices";
import { getOffices } from "./offices";

export * from "./db-model";

const DB_FILE = () => join(environment.supportPath, "busy-db.json");
const CHANGE_LOG_FILE = () => join(environment.supportPath, "user_change_log.jsonl");

async function readDatabaseFile(): Promise<Database> {
  const file = DB_FILE();
  if (!existsSync(file)) return emptyDatabase();
  const db = migrateDatabase(JSON.parse(await readFile(file, "utf-8")));
  // Offices saved by name move to their workspace ID once the offices are known.
  keyOfficesById(db, getOffices(), stableHash);
  return db;
}

/**
 * The saved people and choices, when they belong to the Busy account you are logged in as.
 * Data from another account (or from before a login change that is not checked yet) is not shown.
 */
export async function loadDatabase(): Promise<Database> {
  const db = await readDatabaseFile();
  if (db.accountId && db.accountId !== (await currentAccountId())) return emptyDatabase();
  return db;
}

let tmpCounter = 0;

async function saveDatabase(db: Database): Promise<void> {
  await mkdir(environment.supportPath, { recursive: true });
  const file = DB_FILE();
  // Unique per process and call: a command and a background run may save at the same time.
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  await writeFile(tmp, JSON.stringify(db, null, 2), "utf-8");
  await rename(tmp, file);
}

/**
 * Loads, changes and saves the database in one step, holding a lock so that another command
 * or a background run cannot save in between and undo this change (or this one undo theirs).
 * Data saved under another Busy account is replaced.
 */
export async function updateDatabase(change: (db: Database) => void | Promise<void>): Promise<Database> {
  await mkdir(environment.supportPath, { recursive: true });
  const account = await currentAccountId();
  return withFileLock(`${DB_FILE()}.lock`, async () => {
    let db = await readDatabaseFile();
    if (db.accountId && account && db.accountId !== account) db = emptyDatabase();
    await change(db);
    db.accountId = account ?? db.accountId;
    await saveDatabase(db);
    return db;
  });
}

/**
 * Compares people with the last snapshot: remembers old display names as aliases
 * and appends name and membership changes to the change log.
 */
export async function recordChanges(db: Database): Promise<void> {
  const offices = getOffices();
  const people = buildPeople(db, offices);
  const timestamp = nowIso();
  const lines: string[] = [];
  const nextSnapshot: Database["snapshot"] = {};

  for (const person of people) {
    const memberships = person.memberships.map((m) => `${m.officeId}:${m.userId}`).sort();
    nextSnapshot[person.id] = { displayName: person.displayName, memberships };
    const old = db.snapshot[person.id];
    if (!old) continue;
    if (old.displayName !== person.displayName) {
      const aliases = new Set(db.previousNames[person.id] ?? []);
      aliases.add(old.displayName);
      db.previousNames[person.id] = [...aliases].sort();
      lines.push(
        JSON.stringify({
          timestamp,
          event: "name_changed",
          canonical_id: person.id,
          from: old.displayName,
          to: person.displayName,
        }),
      );
    }
    for (const added of memberships.filter((m) => !old.memberships.includes(m))) {
      const [office_id, user_id] = added.split(":");
      const office_name = offices.find((o) => o.id === office_id)?.name;
      lines.push(
        JSON.stringify({
          timestamp,
          event: "membership_added",
          canonical_id: person.id,
          office_id,
          office_name,
          user_id,
        }),
      );
    }
    for (const removed of old.memberships.filter((m) => !memberships.includes(m))) {
      const [office_id, user_id] = removed.split(":");
      const office_name = offices.find((o) => o.id === office_id)?.name;
      lines.push(
        JSON.stringify({
          timestamp,
          event: "membership_removed",
          canonical_id: person.id,
          office_id,
          office_name,
          user_id,
        }),
      );
    }
  }

  db.snapshot = nextSnapshot;
  if (lines.length) {
    await mkdir(environment.supportPath, { recursive: true });
    await appendFile(CHANGE_LOG_FILE(), lines.join("\n") + "\n", "utf-8");
  }
}
