import { randomUUID } from "node:crypto";
import { createVersionedStore, isRecord, type KeyValueStore, type VersionedSpec } from "../storage/versioned";
import { type AdvancedQuery, validateAdvancedQuery } from "./query";

export interface SavedSearch {
  id: string;
  name: string;
  query: AdvancedQuery;
}

function validate(v: unknown): SavedSearch | undefined {
  if (!isRecord(v) || typeof v.id !== "string" || !/^search-[A-Za-z0-9-]{1,60}$/.test(v.id)) return undefined;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 80) return undefined;
  const query = validateAdvancedQuery(v.query);
  return query ? { id: v.id, name: v.name.trim(), query } : undefined;
}

export function validateSavedSearches(v: unknown): SavedSearch[] {
  return Array.isArray(v)
    ? v
        .map(validate)
        .filter((s): s is SavedSearch => Boolean(s))
        .slice(0, 100)
    : [];
}

export const savedSearchesSpec: VersionedSpec<SavedSearch[]> = {
  key: "saved-searches",
  version: 1,
  fallback: () => [],
  validate: (d) => (Array.isArray(d) ? validateSavedSearches(d) : undefined),
};

export function createSavedSearchStore(storage: KeyValueStore) {
  return createVersionedStore(storage, savedSearchesSpec);
}

export function newSavedSearch(name: string, query: AdvancedQuery): SavedSearch {
  return { id: `search-${randomUUID()}`, name: name.trim(), query };
}
