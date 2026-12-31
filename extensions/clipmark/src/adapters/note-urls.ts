import { homedir, release } from "node:os";
import { join } from "node:path";
import { LinkingError } from "../link";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const notesId = /^x-coredata:\/\/([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})\/ICNote\/p(\d+)$/i;

// Raycast's executeSQL can copy an entire locked database to disk. A failed Notes lookup should just use a local link.
async function noteRows(store: string, keys: string[]) {
  const { DatabaseSync } = await import("node:sqlite");
  const path = join(homedir(), "Library/Group Containers/group.com.apple.notes/NoteStore.sqlite");
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    // The UUID in an AppleScript ID identifies the store. Only the matching row holds the note UUID.
    const sql = `SELECT CAST(Z_PK AS TEXT) AS pk, ZIDENTIFIER AS uuid
      FROM ZICCLOUDSYNCINGOBJECT
      WHERE Z_PK IN (${keys.map(() => "?").join(",")}) AND ZMARKEDFORDELETION IS NOT 1
        AND EXISTS (SELECT 1 FROM Z_METADATA WHERE upper(Z_UUID) = ?)`;
    return database.prepare(sql).all(...keys, store);
  } finally {
    database.close();
  }
}

export async function nativeNoteUrls(ids: string[]) {
  const rows = new Map<string, string>();
  const urls = new Map<string, string>();
  let store: string | undefined;
  for (const id of ids) {
    const match = typeof id === "string" && notesId.exec(id);
    if (!match) throw new LinkingError("Notes did not provide a usable local note ID.");
    store ??= match[1].toUpperCase();
    if (match[1].toUpperCase() === store) rows.set(match[2], id);
  }
  if (!store) return urls;

  try {
    const scheme = Number.parseInt(release(), 10) >= 23 ? "applenotes" : "notes";
    for (const row of await noteRows(store, [...rows.keys()])) {
      if (typeof row.pk !== "string") continue;
      const id = rows.get(row.pk);
      if (id && typeof row.uuid === "string" && uuid.test(row.uuid))
        urls.set(id, `${scheme}://showNote?identifier=${row.uuid}`);
    }
  } catch {
    // The local Raycast link still works without SQLite, database access or a compatible Notes schema.
  }
  return urls;
}
