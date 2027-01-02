import { randomUUID } from "node:crypto";
import {
  createVersionedStore,
  hasDangerousKey,
  isRecord,
  type KeyValueStore,
  type VersionedSpec,
} from "../storage/versioned";
import type { ConflictChoice, SyncMode, SyncState } from "./plan";

export type ProfileMode = SyncMode | "two-way";

/** A saved pair of folders and how to keep them in step. */
export interface SyncProfile {
  id: string;
  name: string;
  source: string;
  dest: string;
  mode: ProfileMode;
  method: "quick" | "checksum";
  conflicts: ConflictChoice;
  ignore: string[];
  lastRun?: number;
}

const MODES: ProfileMode[] = ["update", "mirror", "copy-new", "two-way"];

function validate(v: unknown): SyncProfile | undefined {
  if (!isRecord(v) || hasDangerousKey(v)) return undefined;
  if (typeof v.id !== "string" || !/^sync-[A-Za-z0-9-]{1,60}$/.test(v.id)) return undefined;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 80) return undefined;
  if (typeof v.source !== "string" || !v.source.startsWith("/")) return undefined;
  if (typeof v.dest !== "string" || !v.dest.startsWith("/")) return undefined;
  return {
    id: v.id,
    name: v.name.trim(),
    source: v.source,
    dest: v.dest,
    mode: MODES.includes(v.mode as ProfileMode) ? (v.mode as ProfileMode) : "update",
    method: v.method === "checksum" ? "checksum" : "quick",
    conflicts: v.conflicts === "source" || v.conflicts === "keep-both" ? v.conflicts : "skip",
    ignore: Array.isArray(v.ignore)
      ? v.ignore.filter((x): x is string => typeof x === "string" && x.length <= 200).slice(0, 100)
      : [],
    ...(typeof v.lastRun === "number" && Number.isFinite(v.lastRun) ? { lastRun: v.lastRun } : {}),
  };
}

export function validateProfiles(v: unknown): SyncProfile[] {
  return Array.isArray(v)
    ? v
        .map(validate)
        .filter((p): p is SyncProfile => Boolean(p))
        .slice(0, 50)
    : [];
}

export const syncProfilesSpec: VersionedSpec<SyncProfile[]> = {
  key: "sync-profiles",
  version: 1,
  fallback: () => [],
  validate: (d) => (Array.isArray(d) ? validateProfiles(d) : undefined),
};

export function createProfileStore(storage: KeyValueStore) {
  return createVersionedStore(storage, syncProfilesSpec);
}

export function newProfile(input: Omit<SyncProfile, "id">): SyncProfile {
  return { ...input, id: `sync-${randomUUID()}` };
}

/** Two-way sync remembers what both sides looked like after the last run, per profile. */
export function stateSpec(profileId: string): VersionedSpec<SyncState> {
  return {
    key: `sync-state-${profileId}`,
    version: 1,
    fallback: () => ({}),
    validate: (d) => {
      if (!isRecord(d)) return undefined;
      const out: SyncState = {};
      for (const [rel, v] of Object.entries(d)) {
        if (
          isRecord(v) &&
          typeof v.size === "number" &&
          typeof v.mtimeMs === "number" &&
          !rel.startsWith("/") &&
          !rel.split("/").includes("..")
        )
          out[rel] = { size: v.size, mtimeMs: v.mtimeMs };
      }
      return out;
    },
  };
}

export function createStateStore(storage: KeyValueStore, profileId: string) {
  return createVersionedStore(storage, stateSpec(profileId));
}
