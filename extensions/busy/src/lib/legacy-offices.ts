import type { Database } from "./store";

/**
 * Older databases are keyed by the office names typed into preferences ("Oslo")
 * while offices now carry Busy's own workspace names ("TRY Dig"). When an office
 * has no rows under its name, this finds the old key that holds the same people
 * and renames it, so hidden users and merge rules are kept.
 *
 * A key matches when its rows were fetched from the office's workspace
 * (`raw.workspaceId`) or most of its still-listed users (active rows; people who
 * left are no longer returned) are in `apiUserIds`. User IDs are unique across Busy.
 * If the office already has rows from an earlier refresh, the old rows are merged
 * into them so hidden flags and merges are kept. Returns the old key, if any.
 */
export function adoptLegacyOffice(
  db: Database,
  office: { name: string; id: string },
  apiUserIds: string[],
  otherOfficeNames: string[],
  hash: (value: string, prefix: string) => string,
): string | undefined {
  const taken = new Set(otherOfficeNames);
  const fetched = new Set(apiUserIds);

  let best: { key: string; score: number } | undefined;
  for (const [key, users] of Object.entries(db.offices)) {
    if (taken.has(key) || key === office.name) continue;
    const rows = Object.values(users);
    if (rows.length === 0) continue;
    const fromWorkspace = rows.filter((r) => String(r.raw?.workspaceId ?? "") === office.id).length;
    const listed = rows.filter((r) => r.lifecycle === "active");
    const shared = rows.filter((r) => fetched.has(r.id)).length;
    const expected = Math.max(1, Math.min(listed.length || rows.length, fetched.size));
    const score = Math.max(fromWorkspace / rows.length, shared / expected);
    if (score >= 0.5 && (!best || score > best.score)) best = { key, score };
  }
  if (!best) return undefined;

  renameOffice(db, best.key, office.name, hash);
  return best.key;
}

function renameOffice(db: Database, from: string, to: string, hash: (value: string, prefix: string) => string): void {
  const rows = db.offices[from];
  const existing = db.offices[to];
  if (existing) mergeRows(existing, rows);
  else db.offices[to] = rows;
  delete db.offices[from];
  if (db.refreshedAt[from] !== undefined) {
    if (!existing) db.refreshedAt[to] = db.refreshedAt[from];
    delete db.refreshedAt[from];
  }
  if (db.lastActiveOffice === from) db.lastActiveOffice = to;

  // "Office:Name" merge rules.
  for (const key of Object.keys(db.overrides.canonicalMappings)) {
    if (!key.startsWith(`${from}:`)) continue;
    const target = `${to}:${key.slice(from.length + 1)}`;
    db.overrides.canonicalMappings[target] ??= db.overrides.canonicalMappings[key];
    delete db.overrides.canonicalMappings[key];
  }

  // "Office:userId" memberships in the change-log snapshot.
  for (const entry of Object.values(db.snapshot)) {
    entry.memberships = entry.memberships.map((m) =>
      m.startsWith(`${from}:`) ? `${to}:${m.slice(from.length + 1)}` : m,
    );
  }

  // People who exist in one office get an ID from the office name: move what hangs on it.
  const changed: Record<string, string> = {};
  for (const row of Object.values(rows)) {
    changed[hash(`${from}:${row.id}`, "canon_")] = hash(`${to}:${row.id}`, "canon_");
  }
  // Records already under the new ID (from an earlier refresh) are kept: aliases are joined,
  // and a display name or snapshot already there wins.
  for (const [oldId, newId] of Object.entries(changed)) {
    if (oldId in db.previousNames) {
      const aliases = new Set([...(db.previousNames[newId] ?? []), ...db.previousNames[oldId]]);
      db.previousNames[newId] = [...aliases].sort();
      delete db.previousNames[oldId];
    }
    for (const record of [db.overrides.displayNames, db.snapshot] as Record<string, unknown>[]) {
      if (!(oldId in record)) continue;
      record[newId] ??= record[oldId];
      delete record[oldId];
    }
  }
  for (const [key, value] of Object.entries(db.overrides.canonicalMappings)) {
    if (value in changed) db.overrides.canonicalMappings[key] = changed[value];
  }
}

/** Folds legacy rows into the office's current rows: your choices win, leavers are kept. */
function mergeRows(current: Database["offices"][string], legacy: Database["offices"][string]): void {
  const byId = new Map(Object.values(current).map((row) => [row.id, row]));
  for (const [name, old] of Object.entries(legacy)) {
    const row = byId.get(old.id);
    if (!row) {
      current[name] ??= old;
      continue;
    }
    row.hidden = row.hidden || old.hidden;
    row.reviewed = row.reviewed ?? old.reviewed;
    row.manual = row.manual ?? old.manual;
    const former = new Set([...(row.formerNames ?? []), ...(old.formerNames ?? [])]);
    if (former.size) row.formerNames = [...former].sort();
  }
}
