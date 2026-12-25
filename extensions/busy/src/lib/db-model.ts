import { createHash } from "node:crypto";
import type { BusyApiUser } from "./api";
import type { Office } from "./config";
import { pickDefaultOfficeId } from "./membership.ts";

export type Lifecycle = "active" | "inactive" | "left" | "unknown";

/** One user in one office, keyed by user ID inside its office. */
export interface OfficeUser {
  id: string;
  /** Display name in Busy at the last refresh. */
  name: string;
  lifecycle: Lifecycle;
  lifecycleUpdatedAt: string;
  /** Hidden from the search by you. Does not change anything in Busy. */
  hidden: boolean;
  /** Kept in the list during review, so it leaves the review queue. */
  reviewed?: boolean;
  /** Names this user had in Busy before, detected on refresh. */
  formerNames?: string[];
  /** Scalar fields Busy returned for the user at the last refresh. */
  raw?: Record<string, string | number | boolean>;
}

export interface Overrides {
  /** Normalized names that are different people even if the names match. */
  ignoreNormalizedNames: string[];
  /** "officeId:userId" → canonical ID, to merge memberships that do not share a name. */
  canonicalMappings: Record<string, string>;
  /** Canonical ID → the name to show when merged memberships have different names. */
  displayNames: Record<string, string>;
}

export interface Database {
  version: 2;
  /** The Busy account (Firebase user) this data belongs to. */
  accountId?: string;
  /**
   * Office (Busy workspace) ID → user ID → user. Databases before this were keyed by office
   * name; `keyOfficesById` moves them over once the offices are known.
   */
  offices: Record<string, Record<string, OfficeUser>>;
  overrides: Overrides;
  /** Canonical ID → earlier display names (aliases you can still search for). */
  previousNames: Record<string, string[]>;
  /** Canonical ID → display name and memberships at the last refresh, for the change log. */
  snapshot: Record<string, { displayName: string; memberships: string[] }>;
  /** Office ID → when its users were last fetched. */
  refreshedAt: Record<string, string>;
  /** ID of the office that was active in Busy the last time we checked. */
  lastActiveOfficeId?: string;
  /** Name of that office, saved before offices were keyed by ID. Replaced by `lastActiveOfficeId`. */
  lastActiveOffice?: string;
  /** Workspace ID of the office you land in and go back to. */
  defaultOfficeId?: string;
  /** The one-time "Default office set" toast has been shown. */
  defaultOfficeNotified?: boolean;
}

export interface Membership {
  /** Office name, for display. */
  office: string;
  /** Office ID: the key in `Database.offices`. */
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

const SKIPPED_PREFIXES = ["xxx", "zzz", "Z "];

export function emptyDatabase(): Database {
  return {
    version: 2,
    offices: {},
    overrides: { ignoreNormalizedNames: [], canonicalMappings: {}, displayNames: {} },
    previousNames: {},
    snapshot: {},
    refreshedAt: {},
  };
}

type LegacyRow = Omit<OfficeUser, "name"> & { name?: string };

/**
 * Reads a saved database. Version 1 keyed users by display name, so two people with the
 * same name in one office overwrote each other and a rename dropped merge rules; version 2
 * keys them by user ID. Rows and "Office:Name" merge rules are moved over.
 */
export function migrateDatabase(raw: unknown): Database {
  const empty = emptyDatabase();
  if (!raw || typeof raw !== "object") return empty;
  const parsed = raw as Partial<Omit<Database, "version">> & { version?: number };
  const db: Database = {
    ...empty,
    ...parsed,
    version: 2,
    overrides: { ...empty.overrides, ...parsed.overrides },
  };
  if ((parsed.version ?? 1) >= 2) return db;

  const oldMappings = parsed.overrides?.canonicalMappings ?? {};
  const mappings: Record<string, string> = {};
  const offices: Database["offices"] = {};
  for (const [office, users] of Object.entries((parsed.offices ?? {}) as Record<string, Record<string, LegacyRow>>)) {
    const byId: Record<string, OfficeUser> = {};
    for (const [name, row] of Object.entries(users)) {
      if (!row?.id || byId[row.id]) continue;
      byId[row.id] = { ...row, name };
      const canonical = oldMappings[`${office}:${name}`];
      if (canonical) mappings[`${office}:${row.id}`] = canonical;
    }
    offices[office] = byId;
  }
  db.offices = offices;
  db.overrides.canonicalMappings = mappings;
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

/**
 * Names starting with "z " are extra accounts kept out of the way in Busy. They are hidden
 * from the list (as in the Alfred workflow) but still belong to their person.
 */
export function isAutoHidden(name: string): boolean {
  return name.trim().toLowerCase().startsWith("z ");
}

/** The name used to match people across offices: normalized, without the "z " prefix. */
export function matchKey(name: string): string {
  return normalizeName(name.trim().replace(/^z\s+/i, ""));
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
 * Merges a fresh user list for one office into what we had, by user ID.
 * Keeps your hidden/reviewed choices, records renames as former names,
 * and marks users Busy no longer returns as "left".
 */
export function mergeOfficeUsers(
  previous: Record<string, OfficeUser> | undefined,
  apiUsers: BusyApiUser[],
): Record<string, OfficeUser> {
  const prev = previous ?? {};
  const result: Record<string, OfficeUser> = {};
  const timestamp = nowIso();

  for (const apiUser of apiUsers) {
    const name = apiUser.displayName?.normalize("NFC");
    if (!name || isSkippedName(name) || apiUser.id === undefined || apiUser.id === null) continue;
    const id = String(apiUser.id);
    const prevRow = prev[id];

    const lifecycle: Lifecycle = apiUser.active === true ? "active" : apiUser.active === false ? "inactive" : "unknown";
    const formerNames = new Set(prevRow?.formerNames ?? []);
    if (prevRow && prevRow.name !== name) formerNames.add(prevRow.name);
    formerNames.delete(name);

    result[id] = {
      id,
      name,
      lifecycle,
      lifecycleUpdatedAt: prevRow?.lifecycle === lifecycle ? prevRow.lifecycleUpdatedAt : timestamp,
      hidden: prevRow?.hidden ?? false,
      reviewed: prevRow?.reviewed,
      formerNames: formerNames.size ? [...formerNames].sort() : undefined,
      raw: scalarFields(apiUser),
    };
  }

  for (const [id, row] of Object.entries(prev)) {
    if (result[id] || isSkippedName(row.name)) continue;
    result[id] = {
      ...row,
      lifecycle: "left",
      lifecycleUpdatedAt: row.lifecycle === "left" ? row.lifecycleUpdatedAt : timestamp,
    };
  }
  return result;
}

const byName = (a: OfficeUser, b: OfficeUser) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

/** Builds one entry per real person from the office lists, duplicate detection and your merge rules. */
export function buildPeople(db: Database, offices: Office[]): Person[] {
  const officeById = new Map(offices.map((o) => [o.id, o]));
  const officeName = (id: string) => officeById.get(id)?.name ?? id;
  const ignore = new Set(db.overrides.ignoreNormalizedNames);

  // Same normalized name in several rows → possible duplicate group (as in the Alfred workflow),
  // also two users in one office: usually the same person with an extra account.
  // "Not the Same Person" splits them.
  const groups = new Map<string, number>();
  for (const users of Object.values(db.offices)) {
    for (const user of Object.values(users)) {
      const key = matchKey(user.name);
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
  }

  // Your own users (one per office you belong to) are always one person, also when Busy names
  // one of them differently or with the hidden "z " prefix. A merge you made decides its ID.
  const isMine = (officeId: string, user: OfficeUser) => officeById.get(officeId)?.myUserId === user.id;
  const mine = Object.entries(db.offices).flatMap(([office, users]) =>
    Object.values(users)
      .filter((user) => isMine(office, user))
      .map((user) => db.overrides.canonicalMappings[`${office}:${user.id}`]),
  );
  const myId = mine.find(Boolean) ?? stableHash("me", "canon_");

  const byId = new Map<string, Person>();
  const officeKeys = Object.keys(db.offices).sort(
    (a, b) => officeName(a).localeCompare(officeName(b)) || a.localeCompare(b),
  );
  for (const office of officeKeys) {
    for (const stored of Object.values(db.offices[office]).sort(byName)) {
      const me = isMine(office, stored);
      // Busy lists you as an active user here: a stale "left" from its user list is wrong.
      const user: OfficeUser = me && stored.lifecycle !== "active" ? { ...stored, lifecycle: "active" } : stored;
      const name = user.name;
      const key = matchKey(name);
      const duplicateGroupId = !ignore.has(key) && (groups.get(key) ?? 0) > 1 ? stableHash(key, "dup_") : undefined;
      const canonicalId =
        db.overrides.canonicalMappings[`${office}:${user.id}`] ??
        (me
          ? myId
          : duplicateGroupId
            ? stableHash(duplicateGroupId, "canon_")
            : stableHash(`${office}:${user.id}`, "canon_"));

      const person = byId.get(canonicalId) ?? newPerson(byId, canonicalId, name, duplicateGroupId);
      if (!person.sourceNames.includes(name)) person.sourceNames.push(name);
      person.memberships.push({ office: officeName(office), officeId: office, userId: user.id, name, user });
      if (me) person.isMe = true;
      if (user.lifecycle === "active" && !user.hidden && !isAutoHidden(name)) person.isVisible = true;
      for (const former of user.formerNames ?? []) {
        if (!person.previousNames.includes(former)) person.previousNames.push(former);
      }
    }
  }

  for (const person of byId.values()) {
    person.sourceNames.sort();
    person.hasNameConflict = new Set(person.sourceNames.map(matchKey)).size > 1;
    person.displayName =
      db.overrides.displayNames[person.id] ?? person.sourceNames.find((n) => !isAutoHidden(n)) ?? person.sourceNames[0];
    for (const alias of db.previousNames[person.id] ?? []) {
      if (!person.previousNames.includes(alias)) person.previousNames.push(alias);
    }
    person.previousNames = person.previousNames.filter((n) => !person.sourceNames.includes(n)).sort();
    person.memberships.sort(
      (a, b) =>
        a.office.localeCompare(b.office) || a.officeId.localeCompare(b.officeId) || a.userId.localeCompare(b.userId),
    );
  }

  return [...byId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName, "nb"));
}

function newPerson(byId: Map<string, Person>, id: string, name: string, duplicateGroupId?: string): Person {
  const person: Person = {
    id,
    displayName: name,
    sourceNames: [],
    previousNames: [],
    memberships: [],
    duplicateGroupId,
    hasNameConflict: false,
    isMe: false,
    isVisible: false,
  };
  byId.set(id, person);
  return person;
}

/**
 * One office tag per office. With several users in an office (an old account, a duplicate you
 * hid) the tag stands for the best one: active and not hidden by you, then active, then any.
 * Offices the person is no longer active in are left out when they are active elsewhere.
 * The details panel still lists them all.
 */
export function tagMemberships(person: Person): Membership[] {
  const rank = (m: Membership) => (m.user.lifecycle === "active" ? (m.user.hidden || isAutoHidden(m.name) ? 1 : 2) : 0);
  const best = new Map<string, Membership>();
  for (const m of person.memberships) {
    const current = best.get(m.officeId);
    if (!current || rank(m) > rank(current)) best.set(m.officeId, m);
  }
  const tags = person.memberships.filter((m) => best.get(m.officeId) === m);
  // An office the person has left says nothing while they are active somewhere else.
  const active = tags.filter((m) => m.user.lifecycle === "active");
  return active.length ? active : tags;
}

/** Updates one row by office ID and user ID. Returns false when it was not found. */
export function changeOfficeUser(
  db: Database,
  officeId: string,
  userId: string,
  change: (u: OfficeUser) => void,
): boolean {
  const row = db.offices[officeId]?.[userId];
  if (!row) return false;
  change(row);
  return true;
}
