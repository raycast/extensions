import { lstat } from "node:fs/promises";
import { createVersionedStore, isRecord, type KeyValueStore, type VersionedSpec } from "../storage/versioned";
import { nameKey } from "../filesystem/names";

/** Which folder each destination was last synced from by a workflow: destination → source. */
export type SyncOrigins = Record<string, string>;

const MAX_ORIGINS = 500;

export const syncOriginsSpec: VersionedSpec<SyncOrigins> = {
  key: "sync-origins",
  version: 1,
  fallback: () => ({}),
  validate: (d) =>
    isRecord(d)
      ? Object.fromEntries(
          Object.entries(d).filter(
            (e): e is [string, string] => e[0].startsWith("/") && typeof e[1] === "string" && e[1].startsWith("/"),
          ),
        )
      : undefined,
};

export function createSyncOriginStore(storage: KeyValueStore) {
  return createVersionedStore(storage, syncOriginsSpec);
}

/** Remembers a sync, keeping the most recent ones. */
export function withOrigin(origins: SyncOrigins, dest: string, source: string): SyncOrigins {
  const key = nameKey(dest);
  const rest = Object.entries(origins).filter(([k]) => k !== key);
  return Object.fromEntries([...rest, [key, source] as const].slice(-MAX_ORIGINS));
}

const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  );

/**
 * The other folder whose copy is already at `dest`, if syncing `source` there would mix the two.
 * A source that's gone was moved or deleted, so its copy can be carried on from the new place; one on a
 * drive that isn't connected may still be there, so it counts.
 */
export async function otherOrigin(origins: SyncOrigins, dest: string, source: string): Promise<string | undefined> {
  const last = origins[nameKey(dest)];
  if (!last || nameKey(last) === nameKey(source) || !(await exists(dest))) return undefined;
  const drive = /^\/Volumes\/[^/]+/.exec(last)?.[0];
  return (await exists(last)) || (drive && !(await exists(drive))) ? last : undefined;
}

export function mixMessage(dest: string, source: string, other: string): string {
  return `${dest} already holds the copy of ${other}. Syncing ${source} there would mix them; choose another destination`;
}
