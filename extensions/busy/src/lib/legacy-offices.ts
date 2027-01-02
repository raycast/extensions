import type { Database } from "./db-model.ts";

type Hash = (value: string, prefix: string) => string;

/**
 * Offices used to be keyed by name, so two workspaces with the same name shared one entry.
 * Moves each name key to its workspace ID: the workspace most of its rows were fetched from
 * (`raw.workspaceId`), else the one office with that name. Keys that match neither (names
 * typed into preferences long ago) are left for `adoptLegacyOffice`. Also turns the saved
 * active office name into an ID.
 */
export function keyOfficesById(db: Database, offices: { id: string; name: string }[], hash: Hash): void {
  if (offices.length === 0) return;
  const ids = new Set(offices.map((o) => o.id));
  for (const key of Object.keys(db.offices)) {
    if (ids.has(key)) continue;
    const counts = new Map<string, number>();
    for (const row of Object.values(db.offices[key])) {
      const id = String(row.raw?.workspaceId ?? "");
      if (ids.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const fromWorkspace = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    const named = offices.filter((o) => o.name.toLowerCase() === key.toLowerCase());
    const target = fromWorkspace ?? (named.length === 1 ? named[0].id : undefined);
    if (target) renameOffice(db, key, target, hash);
  }
  if (db.lastActiveOffice !== undefined) {
    const named = offices.filter((o) => o.name.toLowerCase() === db.lastActiveOffice!.toLowerCase());
    if (db.lastActiveOfficeId === undefined && named.length === 1) db.lastActiveOfficeId = named[0].id;
    delete db.lastActiveOffice;
  }
}

/**
 * Older databases are keyed by the office names typed into preferences ("Oslo"), which
 * `keyOfficesById` cannot place. When an office has no rows under its ID, this finds the old
 * key that holds the same people and moves it to the office's ID, so hidden users and merge
 * rules are kept.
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
  otherOfficeIds: string[],
  hash: Hash,
): string | undefined {
  const taken = new Set(otherOfficeIds);
  const fetched = new Set(apiUserIds);

  let best: { key: string; score: number } | undefined;
  for (const [key, users] of Object.entries(db.offices)) {
    if (taken.has(key) || key === office.id) continue;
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

  renameOffice(db, best.key, office.id, hash);
  return best.key;
}

function renameOffice(db: Database, from: string, to: string, hash: Hash): void {
  const rows = db.offices[from];
  const existing = db.offices[to];
  if (existing) mergeRows(existing, rows);
  else db.offices[to] = rows;
  delete db.offices[from];
  if (db.refreshedAt[from] !== undefined) {
    if (!existing) db.refreshedAt[to] = db.refreshedAt[from];
    delete db.refreshedAt[from];
  }

  // "office:userId" merge rules.
  for (const key of Object.keys(db.overrides.canonicalMappings)) {
    if (!key.startsWith(`${from}:`)) continue;
    const target = `${to}:${key.slice(from.length + 1)}`;
    db.overrides.canonicalMappings[target] ??= db.overrides.canonicalMappings[key];
    delete db.overrides.canonicalMappings[key];
  }

  // "office:userId" memberships in the change-log snapshot.
  for (const entry of Object.values(db.snapshot)) {
    entry.memberships = entry.memberships.map((m) =>
      m.startsWith(`${from}:`) ? `${to}:${m.slice(from.length + 1)}` : m,
    );
  }

  // People who exist in one office get an ID from the office key: move what hangs on it.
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
  for (const [id, old] of Object.entries(legacy)) {
    const row = current[id];
    if (!row) {
      current[id] = old;
      continue;
    }
    row.hidden = row.hidden || old.hidden;
    row.reviewed = row.reviewed ?? old.reviewed;
    const former = new Set([...(row.formerNames ?? []), ...(old.formerNames ?? [])]);
    if (former.size) row.formerNames = [...former].sort();
  }
}
