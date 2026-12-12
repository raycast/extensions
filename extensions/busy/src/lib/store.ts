import { environment } from "@raycast/api";
import { createHash } from "crypto";
import { existsSync } from "fs";
import { appendFile, mkdir, readFile, rename, writeFile } from "fs/promises";
import { join } from "path";
import { BusyApiUser } from "./api";
import type { Office } from "./config";
import { getOffices } from "./offices";
import { pickDefaultOfficeId } from "./membership";

export type Lifecycle = "active" | "inactive" | "left" | "unknown";

/** One user in one office, keyed by display name inside its office. */
export interface OfficeUser {
  id: string;
  lifecycle: Lifecycle;
  lifecycleUpdatedAt: string;
  /** Hidden from the search by you. Does not change anything in Busy. */
  hidden: boolean;
  /** Kept in the list during review, so it leaves the review queue. */
  reviewed?: boolean;
  /** Added by hand rather than fetched. */
  manual?: boolean;
  /** Names this user had in Busy before, detected on refresh. */
  formerNames?: string[];
  /** Scalar fields Busy returned for the user at the last refresh. */
  raw?: Record<string, string | number | boolean>;
}

export interface Overrides {
  /** Normalized names that are different people even if the names match. */
  ignoreNormalizedNames: string[];
  /** "Office:Name" → canonical ID, to merge memberships that do not share a name. */
  canonicalMappings: Record<string, string>;
  /** Canonical ID → the name to show when merged memberships have different names. */
  displayNames: Record<string, string>;
}

export interface Database {
  version: 1;
  offices: Record<string, Record<string, OfficeUser>>;
  overrides: Overrides;
  /** Canonical ID → earlier display names (aliases you can still search for). */
  previousNames: Record<string, string[]>;
  /** Canonical ID → display name and memberships at the last refresh, for the change log. */
  snapshot: Record<string, { displayName: string; memberships: string[] }>;
  refreshedAt: Record<string, string>;
  /** Office that was active in Busy the last time we checked. */
  lastActiveOffice?: string;
  /** Workspace ID of the office you land in and go back to. */
  defaultOfficeId?: string;
  /** The one-time "Default office set" toast has been shown. */
  defaultOfficeNotified?: boolean;
}

export interface Membership {
  office: string;
  officeId: string;
  userId: string;
  name: string;
  user: OfficeUser;
}

export interface Person {
  id: string;
  displayName: string;
  sourceNames: string[];
  previousNames: string[];
  memberships: Membership[];
  duplicateGroupId?: string;
  /** Merged by hand from memberships with different names. */
  hasNameConflict: boolean;
  isMe: boolean;
  /** At least one membership is active in Busy and not hidden by you. */
  isVisible: boolean;
}

const DB_FILE = () => join(environment.supportPath, "busy-db.json");
const CHANGE_LOG_FILE = () => join(environment.supportPath, "user_change_log.jsonl");

const SKIPPED_PREFIXES = ["xxx", "zzz", "Z "];

export function emptyDatabase(): Database {
  return {
    version: 1,
    offices: {},
    overrides: { ignoreNormalizedNames: [], canonicalMappings: {}, displayNames: {} },
    previousNames: {},
    snapshot: {},
    refreshedAt: {},
  };
}

export async function loadDatabase(): Promise<Database> {
  const file = DB_FILE();
  if (!existsSync(file)) return emptyDatabase();
  const parsed = JSON.parse(await readFile(file, "utf-8")) as Partial<Database>;
  const empty = emptyDatabase();
  return { ...empty, ...parsed, overrides: { ...empty.overrides, ...parsed.overrides } };
}

let tmpCounter = 0;

export async function saveDatabase(db: Database): Promise<void> {
  await mkdir(environment.supportPath, { recursive: true });
  const file = DB_FILE();
  // Unique per process and call: a command and a background run may save at the same time.
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`;
  await writeFile(tmp, JSON.stringify(db, null, 2), "utf-8");
  await rename(tmp, file);
}

/** Loads, changes and saves the database in one step. */
export async function updateDatabase(change: (db: Database) => void | Promise<void>): Promise<Database> {
  const db = await loadDatabase();
  await change(db);
  await saveDatabase(db);
  return db;
}

/** The default office: your saved choice if it still exists, else the active one, else the first. */
export function getDefaultOffice(db: Database, offices: Office[], activeId?: string): Office | undefined {
  const id = pickDefaultOfficeId(
    offices.map((o) => o.id),
    db.defaultOfficeId,
    activeId,
  );
  return offices.find((o) => o.id === id);
}

export function setDefaultOffice(db: Database, officeId: string): void {
  db.defaultOfficeId = officeId;
}

export const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

export function normalizeName(name: string): string {
  return (name || "").normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
}

/** Same IDs as the Alfred workflow, so imported merge rules keep working. */
export function stableHash(value: string, prefix: string): string {
  return prefix + createHash("sha1").update(value, "utf8").digest("hex").slice(0, 12);
}

export function isSkippedName(name: string | undefined): boolean {
  return !name || SKIPPED_PREFIXES.some((p) => name.startsWith(p));
}

/** Names starting with "z " are never shown, as in the Alfred workflow. */
function isAutoHidden(name: string): boolean {
  return name.trim().toLowerCase().startsWith("z ");
}

function scalarFields(user: BusyApiUser): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(user)) {
    if (value === null || value === undefined) continue;
    if (typeof value === "string" && value.length > 300) continue;
    if (["string", "number", "boolean"].includes(typeof value)) out[key] = value as string | number | boolean;
  }
  return out;
}

/**
 * Merges a fresh user list for one office into what we had.
 * Keeps your hidden/reviewed choices, detects renames by user ID,
 * and marks users Busy no longer returns as "left".
 */
export function mergeOfficeUsers(
  previous: Record<string, OfficeUser> | undefined,
  apiUsers: BusyApiUser[],
): Record<string, OfficeUser> {
  const prev = previous ?? {};
  const prevById = new Map<string, [string, OfficeUser]>();
  for (const [name, row] of Object.entries(prev)) prevById.set(row.id, [name, row]);

  const result: Record<string, OfficeUser> = {};
  const usedPrevNames = new Set<string>();
  const timestamp = nowIso();

  for (const apiUser of apiUsers) {
    const name = apiUser.displayName?.normalize("NFC");
    if (isSkippedName(name) || apiUser.id === undefined || apiUser.id === null) continue;
    const id = String(apiUser.id);
    const byId = prevById.get(id);
    const [prevName, prevRow] = byId ?? (prev[name!] ? [name!, prev[name!]] : [undefined, undefined]);
    if (prevName) usedPrevNames.add(prevName);

    const lifecycle: Lifecycle = apiUser.active === true ? "active" : apiUser.active === false ? "inactive" : "unknown";
    const formerNames = new Set(prevRow?.formerNames ?? []);
    if (prevName && prevName !== name) formerNames.add(prevName);

    result[name!] = {
      id,
      lifecycle,
      lifecycleUpdatedAt: prevRow?.lifecycle === lifecycle ? prevRow.lifecycleUpdatedAt : timestamp,
      hidden: prevRow?.hidden ?? false,
      reviewed: prevRow?.reviewed,
      manual: prevRow?.manual,
      formerNames: formerNames.size ? [...formerNames].sort() : undefined,
      raw: scalarFields(apiUser),
    };
  }

  for (const [name, row] of Object.entries(prev)) {
    if (usedPrevNames.has(name) || result[name] || isSkippedName(name)) continue;
    result[name] = {
      ...row,
      lifecycle: "left",
      lifecycleUpdatedAt: row.lifecycle === "left" ? row.lifecycleUpdatedAt : timestamp,
    };
  }
  return result;
}

/** Builds one entry per real person from the office lists, duplicate detection and your merge rules. */
export function buildPeople(db: Database, offices: Office[] = getOffices()): Person[] {
  const officeIds = new Map(offices.map((o) => [o.name, o]));
  const ignore = new Set(db.overrides.ignoreNormalizedNames);

  // Same normalized name in several rows → possible duplicate group (as in the Alfred workflow).
  const groups = new Map<string, number>();
  for (const users of Object.values(db.offices)) {
    for (const name of Object.keys(users)) {
      const key = normalizeName(name);
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
  }

  const byId = new Map<string, Person>();
  for (const office of Object.keys(db.offices).sort()) {
    const users = db.offices[office];
    for (const name of Object.keys(users).sort()) {
      if (isAutoHidden(name)) continue;
      const user = users[name];
      const key = normalizeName(name);
      const duplicateGroupId = !ignore.has(key) && (groups.get(key) ?? 0) > 1 ? stableHash(key, "dup_") : undefined;
      const canonicalId =
        db.overrides.canonicalMappings[`${office}:${name}`] ??
        (duplicateGroupId ? stableHash(duplicateGroupId, "canon_") : stableHash(`${office}:${user.id}`, "canon_"));

      let person = byId.get(canonicalId);
      if (!person) {
        person = {
          id: canonicalId,
          displayName: name,
          sourceNames: [],
          previousNames: [],
          memberships: [],
          duplicateGroupId,
          hasNameConflict: false,
          isMe: false,
          isVisible: false,
        };
        byId.set(canonicalId, person);
      }
      const officeConfig = officeIds.get(office);
      if (!person.sourceNames.includes(name)) person.sourceNames.push(name);
      person.memberships.push({ office, officeId: officeConfig?.id ?? "", userId: user.id, name, user });
      if (officeConfig && officeConfig.myUserId === user.id) person.isMe = true;
      if (user.lifecycle === "active" && !user.hidden) person.isVisible = true;
      for (const former of user.formerNames ?? []) {
        if (!person.previousNames.includes(former)) person.previousNames.push(former);
      }
    }
  }

  for (const person of byId.values()) {
    person.sourceNames.sort();
    person.hasNameConflict = new Set(person.sourceNames.map(normalizeName)).size > 1;
    person.displayName = db.overrides.displayNames[person.id] ?? person.sourceNames[0];
    for (const alias of db.previousNames[person.id] ?? []) {
      if (!person.previousNames.includes(alias)) person.previousNames.push(alias);
    }
    person.previousNames = person.previousNames.filter((n) => !person.sourceNames.includes(n)).sort();
    person.memberships.sort((a, b) => a.office.localeCompare(b.office) || a.userId.localeCompare(b.userId));
  }

  return [...byId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName, "nb"));
}

/**
 * Compares people with the last snapshot: remembers old display names as aliases
 * and appends name and membership changes to the change log.
 */
export async function recordChanges(db: Database): Promise<void> {
  const people = buildPeople(db);
  const timestamp = nowIso();
  const lines: string[] = [];
  const nextSnapshot: Database["snapshot"] = {};

  for (const person of people) {
    const memberships = person.memberships.map((m) => `${m.office}:${m.userId}`).sort();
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
      const [office_name, user_id] = added.split(":");
      lines.push(
        JSON.stringify({ timestamp, event: "membership_added", canonical_id: person.id, office_name, user_id }),
      );
    }
    for (const removed of old.memberships.filter((m) => !memberships.includes(m))) {
      const [office_name, user_id] = removed.split(":");
      lines.push(
        JSON.stringify({ timestamp, event: "membership_removed", canonical_id: person.id, office_name, user_id }),
      );
    }
  }

  db.snapshot = nextSnapshot;
  if (lines.length) {
    await mkdir(environment.supportPath, { recursive: true });
    await appendFile(CHANGE_LOG_FILE(), lines.join("\n") + "\n", "utf-8");
  }
}

/** Updates one row by office and user ID. Returns false when it was not found. */
export function changeOfficeUser(
  db: Database,
  office: string,
  userId: string,
  change: (u: OfficeUser) => void,
): boolean {
  const users = db.offices[office];
  if (!users) return false;
  const row = Object.values(users).find((u) => u.id === userId);
  if (!row) return false;
  change(row);
  return true;
}
