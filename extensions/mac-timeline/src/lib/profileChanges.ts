import { createHmac, randomBytes } from "node:crypto";
import { eventId, ProfileScope, SettingChange } from "./events";
import { KNOWN_NAMES } from "./knownSettings";
import type { ProfileAccess, ProfileStore } from "./profileLock";
import { profileKey } from "./profileLog";
import { InstalledProfile, Inventory, parsePropertyList, Payload, Value } from "./profiles";

/**
 * Every setting value is "#" and a salted hash. The path is the key, as JSON, with names that are not known
 * hashed too, and so is the identifier.
 */
interface PayloadSnapshot {
  identifier?: string;
  type: string;
  settings: Record<string, string>;
}

export interface ProfileSnapshot {
  scope: ProfileScope;
  identifier: string;
  uuid: string;
  name: string;
  organization?: string;
  installSource?: string;
  installDate: string;
  payloads: PayloadSnapshot[];
}

export interface ProfileChange extends Omit<ProfileSnapshot, "payloads"> {
  id: string;
  kind: "added" | "removed" | "changed";
  previousUuid?: string;
  /** The two reports between which it happened. */
  from: string;
  to: string;
  settings?: SettingChange[];
}

/** Data without a version still has numbers and names readable and is rewritten when first read. */
const VERSION = 2;

export interface ProfileData {
  version: typeof VERSION;
  salt: string;
  scopes: Partial<Record<ProfileScope, { takenAt: string; profiles: ProfileSnapshot[] }>>;
  changes: ProfileChange[];
}

const RETENTION = 30 * 24 * 60 * 60_000;
const SCOPES: ProfileScope[] = ["Device", "User"];

/** Sorted keys, so that the same value always gives the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value) ?? "null";
  const entries = Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`);
  return `{${entries.join(",")}}`;
}

/** The paths to single values. Lists are one value, except the lists of managed preferences. */
function flatten(value: unknown, path: string[], found: [string[], unknown][]): [string[], unknown][] {
  const parent = path[path.length - 1];
  const expand = !Array.isArray(value) || parent === "Forced" || parent === "Set-Once";
  const entries = typeof value === "object" && value !== null && expand ? Object.entries(value) : [];
  if (entries.length === 0) found.push([path, value]);
  else entries.forEach(([key, child]) => flatten(child, [...path, key], found));
  return found;
}

/** Further details of a payload, as one entry per name. Their order says nothing. */
function otherInfo(info: unknown): Record<string, unknown> {
  const values = new Map<string, unknown[]>();
  for (const entry of Array.isArray(info) ? info : info ? [info] : []) {
    const fields = typeof entry === "object" && entry !== null ? Object.entries(entry) : [["value", entry]];
    for (const [name, value] of fields) {
      const item = Array.isArray(value) ? [...value].sort((a, b) => canonical(a).localeCompare(canonical(b))) : value;
      values.set(name, [...(values.get(name) ?? []), item]);
    }
  }
  return Object.fromEntries(
    [...values].map(([name, list]) => [
      name,
      list.length === 1 ? list[0] : list.map(canonical).sort((a, b) => a.localeCompare(b)),
    ]),
  );
}

const hash = (text: string, salt: string) => `#${createHmac("sha256", salt).update(text).digest("hex")}`;
const hashValue = (value: unknown, salt: string) => hash(canonical(value), salt);
/** Set apart from values, so that a name and a value that are equal do not look it. */
const hashName = (name: string, salt: string) => hash(`name\u0000${name}`, salt);

/** Keeps known names and the positions in the lists of managed preferences. */
const protectPath = (path: string[], salt: string) =>
  path.map((part, index) => {
    const position = /^(Forced|Set-Once)$/.test(path[index - 1] ?? "") && /^\d{1,3}$/.test(part);
    return position || KNOWN_NAMES.has(part) ? part : hashName(part, salt);
  });

function snapshotPayload(payload: Payload, salt: string): PayloadSnapshot {
  // What does not parse counts as a single value.
  const data: Value | undefined =
    payload.data === undefined ? undefined : (parsePropertyList(payload.data) ?? payload.data);
  const found = data === undefined ? [] : flatten(data, [], []);
  const info = otherInfo(payload.otherInfo);
  if (Object.keys(info).length > 0) flatten(info, ["other_info"], found);

  const settings = found.map(([path, value]) => [JSON.stringify(protectPath(path, salt)), hashValue(value, salt)]);
  const identifier = payload.identifier && hashName(payload.identifier, salt);
  return { identifier, type: payload.type, settings: Object.fromEntries(settings) };
}

function snapshotProfile(profile: InstalledProfile, salt: string): ProfileSnapshot {
  const { installDate, payloads, ...rest } = profile;
  return {
    ...rest,
    installDate: installDate.toISOString(),
    payloads: payloads.map((payload) => snapshotPayload(payload, salt)),
  };
}

/** By identifier, otherwise by a type that occurs exactly once on both sides. */
function pairPayloads(before: PayloadSnapshot[], after: PayloadSnapshot[]) {
  const rest = new Set(after);
  const pairs: [PayloadSnapshot | undefined, PayloadSnapshot | undefined][] = [];
  const unmatched: PayloadSnapshot[] = [];
  for (const old of before) {
    const match = old.identifier ? [...rest].find((item) => item.identifier === old.identifier) : undefined;
    if (match) pairs.push([old, match]);
    else unmatched.push(old);
    if (match) rest.delete(match);
  }
  const single = (list: PayloadSnapshot[], type: string) => list.filter((item) => item.type === type).length === 1;
  for (const old of unmatched) {
    const match =
      single(before, old.type) && single(after, old.type)
        ? [...rest].find((item) => item.type === old.type)
        : undefined;
    pairs.push([old, match]);
    if (match) rest.delete(match);
  }
  rest.forEach((item) => pairs.push([undefined, item]));
  return pairs;
}

function compareSettings(before: ProfileSnapshot, after: ProfileSnapshot): SettingChange[] {
  return pairPayloads(before.payloads, after.payloads).flatMap(([old, current]) => {
    const [first, second] = [old?.settings ?? {}, current?.settings ?? {}];
    const payload = (current ?? old!).type;
    return [...new Set([...Object.keys(first), ...Object.keys(second)])].sort().flatMap((key) => {
      if (first[key] === second[key]) return [];
      const kind = !Object.hasOwn(first, key) ? "added" : !Object.hasOwn(second, key) ? "removed" : "changed";
      return [{ payload, path: JSON.parse(key) as string[], kind } as SettingChange];
    });
  });
}

function change(
  kind: ProfileChange["kind"],
  profile: ProfileSnapshot,
  from: string,
  to: string,
  extra: Partial<ProfileChange> = {},
): ProfileChange {
  const { scope, identifier, uuid, name, organization, installSource, installDate } = profile;
  // Built from what was found, not when, so that two reports at once record it only once.
  const id = eventId("profile-change", kind, scope, identifier, uuid, installDate);
  return { id, kind, scope, identifier, uuid, name, organization, installSource, installDate, from, to, ...extra };
}

function compareProfiles(before: ProfileSnapshot[], after: ProfileSnapshot[], from: string, to: string) {
  const old = new Map(before.map((profile) => [profileKey(profile), profile]));
  const found: ProfileChange[] = [];
  for (const profile of after) {
    const previous = old.get(profileKey(profile));
    old.delete(profileKey(profile));
    if (!previous) found.push(change("added", profile, from, to));
    // Without a new installation, differences come from the way the report prints them.
    else if (previous.installDate !== profile.installDate || previous.uuid !== profile.uuid) {
      const settings = compareSettings(previous, profile);
      found.push(change("changed", profile, from, to, { previousUuid: previous.uuid, settings }));
    }
  }
  old.forEach((profile) => found.push(change("removed", profile, from, to)));
  return found;
}

/**
 * Hides what older versions stored readably. Values hash as they do now, plain numbers included, so that
 * no setting seems to have changed.
 */
function migrate({ salt, scopes, changes }: ProfileData): ProfileData {
  const payload = ({ identifier, type, settings }: PayloadSnapshot): PayloadSnapshot => ({
    identifier: identifier && hashName(identifier, salt),
    type,
    settings: Object.fromEntries(
      Object.entries(settings).map(([key, value]) => [
        JSON.stringify(protectPath(JSON.parse(key) as string[], salt)),
        value.startsWith("#") ? value : hashValue(value, salt),
      ]),
    ),
  });
  return {
    version: VERSION,
    salt,
    scopes: Object.fromEntries(
      Object.entries(scopes).map(([scope, state]) => [
        scope,
        { ...state, profiles: state.profiles.map((item) => ({ ...item, payloads: item.payloads.map(payload) })) },
      ]),
    ),
    changes: changes.map((item) => ({
      ...item,
      // Without the values of before and after that older versions added.
      settings: item.settings?.map((setting) => ({
        payload: setting.payload,
        path: protectPath(setting.path, salt),
        kind: setting.kind,
      })),
    })),
  };
}

function parseProfileData(stored: string): { data: ProfileData; outdated: boolean } {
  try {
    const data = JSON.parse(stored) as ProfileData;
    if (data.salt && data.scopes && Array.isArray(data.changes)) {
      if (data.version === VERSION) return { data, outdated: false };
      if (data.version === undefined) return { data: migrate(data), outdated: true };
    }
  } catch {
    // Reported below, without quoting the stored text.
  }
  throw new Error("The stored profile data is damaged. Delete Stored Profile Data removes it.");
}

/** Never returns what an older version stored readably, also if it could not be rewritten. */
export async function readProfileData(store: Pick<ProfileStore, "read">): Promise<ProfileData | undefined> {
  const stored = await store.read();
  return stored ? parseProfileData(stored).data : undefined;
}

/** The data under the lock. That of an older version is rewritten before anything else happens. */
async function openProfileData(access: ProfileAccess): Promise<ProfileData | undefined> {
  const stored = await access.read();
  if (!stored) return undefined;
  const { data, outdated } = parseProfileData(stored);
  if (outdated) await access.write(JSON.stringify(data));
  return data;
}

export async function migrateProfileData(store: ProfileStore): Promise<void> {
  if (await store.read()) await store.exclusive(openProfileData);
}

export interface Recording {
  /** Undefined while the comparison is off. */
  data?: ProfileData;
  added: ProfileChange[];
  problems: string[];
  /** How many profiles of this report were written. Scopes that were left out do not count. */
  recorded: number;
}

interface RecordOptions {
  now: Date;
  /** Turns the comparison on, unless data was deleted since `deletion` was taken. */
  enable?: { deletion: string | undefined };
}

/**
 * Compares a report with the stored one and keeps it. Without `enable`, nothing is stored while the
 * comparison is off. An undefined inventory is a failed report, which leaves the stored state as it is.
 */
export async function recordProfiles(
  store: ProfileStore,
  inventory: Inventory | undefined,
  options: RecordOptions,
): Promise<Recording> {
  // Looked at without the lock first, so that nothing at all is written while the comparison is off.
  if (!(await store.read()) && (!options.enable || !inventory)) return { added: [], problems: [], recorded: 0 };
  return store.exclusive((access) => record(access, inventory, options));
}

/** Everything from reading to writing, so that neither another run nor a deletion gets in between. */
async function record(
  access: ProfileAccess,
  inventory: Inventory | undefined,
  { now, enable }: RecordOptions,
): Promise<Recording> {
  const stored = await openProfileData(access);
  if (!stored && (!enable || !inventory || (await access.deletion()) !== enable.deletion)) {
    return { added: [], problems: [], recorded: 0 };
  }

  const oldest = now.getTime() - RETENTION;
  const data: ProfileData = stored ?? {
    version: VERSION,
    salt: randomBytes(32).toString("hex"),
    scopes: {},
    changes: [],
  };
  data.changes = data.changes.filter((item) => Date.parse(item.to) >= oldest);
  const found: ProfileChange[] = [];
  const problems: string[] = [];
  let recorded = 0;
  for (const scope of SCOPES) {
    let previous = data.scopes[scope];
    if (previous && Date.parse(previous.takenAt) < oldest) previous = data.scopes[scope] = undefined;
    // A report that started earlier than the stored one has nothing to add.
    if (!inventory || (previous && Date.parse(previous.takenAt) > now.getTime())) continue;
    const current = inventory.profiles.filter((profile) => profile.scope === scope);
    const vanished = current.length === 0 && (previous?.profiles.length ?? 0) > 0;
    // A part of a scope would make the unreadable profiles look removed.
    if (inventory.incomplete.includes(scope)) {
      const kept = previous ? " The last recorded state is kept." : "";
      problems.push(`${scope} profiles were not recorded, as some could not be read.${kept}`);
      continue;
    }
    if (vanished) {
      problems.push(
        `The report lists no ${scope.toLowerCase()} profiles although there were some before, so the last recorded state is kept.`,
      );
      continue;
    }
    const profiles = current.map((profile) => snapshotProfile(profile, data.salt));
    const takenAt = now.toISOString();
    if (previous) found.push(...compareProfiles(previous.profiles, profiles, previous.takenAt, takenAt));
    data.scopes[scope] = { takenAt, profiles };
    recorded += profiles.length;
  }
  // Turning it on with nothing to compare against would only look like a success.
  if (!stored && recorded === 0 && inventory?.incomplete.length) return { added: [], problems, recorded };
  const known = new Set(data.changes.map((item) => item.id));
  const added = found.filter((item) => !known.has(item.id));
  data.changes.push(...added);
  await access.write(JSON.stringify(data));
  return { data, added, problems, recorded };
}
