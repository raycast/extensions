import type { RecordKind, RecordModel, RecordRef } from "./model";
import { loginFingerprint } from "./yc";

// Records already downloaded this session, by person or company id, or by
// post, deal or article id (the same ids in untyped and typed results). In
// memory only, so nothing outlives the command, and tied to the login they
// were downloaded under: a login, logout or account switch in a terminal
// while the command stays open empties it (see `sessionCache`).
//
// Each source is kept separately and merged on read, so whichever arrived
// first, nothing is lost:
// - rich: an untyped search result (prose, founders, roles, a post's top
//   comment, a deal's details, an article's body);
// - typed: a typed search row (Status, Team Size, Website, partners);
// - staff: a YC staff row (Title, Email, Teams, assistant). It is not a
//   profile, so an entry holding only staff facts still counts as not yet
//   downloaded, and RecordScreen fetches the profile.
type CacheSource = "rich" | "typed" | "staff";
type CachedSources = Partial<Record<CacheSource, RecordModel>>;
const recordCache = new Map<string, CachedSources>();
let cacheLogin: string | undefined;

// The cache, once it is known to belong to the current login. A changed login
// empties it; an unreadable one empties it and returns undefined, so nothing
// is served or kept. A token refresh also rewrites the credentials file, which
// costs one refetch and nothing else.
function sessionCache(): Map<string, CachedSources> | undefined {
  const login = loginFingerprint();
  if (login !== cacheLogin || login === undefined) {
    recordCache.clear();
    cacheLogin = login;
  }
  return login === undefined ? undefined : recordCache;
}

const refKey = (ref: Pick<RecordRef, "kind" | "id">) => `${ref.kind}-${ref.id}`;

// Content records have no RecordRef; their kind and id are the same in both
// result shapes. Comments stay out: a typed comment row has its own id space.
const CONTENT_KINDS: ReadonlySet<RecordKind> = new Set(["post", "deal", "startup_library", "knowledge_base"]);

function cacheKeyOf(m: RecordModel): string | undefined {
  if (m.ref) return refKey(m.ref);
  return CONTENT_KINDS.has(m.kind) && Number.isSafeInteger(m.id) && m.id > 0 ? `${m.kind}-${m.id}` : undefined;
}

export function rememberRecords(models: RecordModel[], source: "rich" | "typed"): void {
  const cache = sessionCache();
  if (!cache) return;
  for (const m of models) {
    const key = cacheKeyOf(m);
    if (!key) continue;
    cache.set(key, { ...cache.get(key), [m.kind === "staff" ? "staff" : source]: m });
  }
}

// `base`, plus every fact from `extra` it doesn't already show.
export function mergeModels(base: RecordModel, extra: RecordModel): RecordModel {
  const titles = new Set(base.metadata.map((m) => m.title));
  const relatedKeys = new Set(base.related.map(refKey));
  const copyTitles = new Set(base.copies.map((c) => c.title));
  return {
    ...base,
    metadata: [...base.metadata, ...extra.metadata.filter((m) => !titles.has(m.title))],
    related: [...base.related, ...extra.related.filter((r) => !relatedKeys.has(refKey(r)))],
    partners: base.partners?.length ? base.partners : extra.partners,
    copies: [...base.copies, ...extra.copies.filter((c) => !copyTitles.has(c.title))],
  };
}

function mergeSources({ rich, typed, staff }: CachedSources): RecordModel | undefined {
  const [base, ...rest] = [rich, typed, staff].filter((m): m is RecordModel => m !== undefined);
  return base ? rest.reduce(mergeModels, base) : undefined;
}

// Everything held for this record, staff facts included.
export function cachedRecord(ref: Pick<RecordRef, "kind" | "id">): RecordModel | undefined {
  const sources = sessionCache()?.get(refKey(ref));
  return sources ? mergeSources(sources) : undefined;
}

// The same, but only once a profile (rich or typed) has been downloaded.
export function cachedProfile(ref: Pick<RecordRef, "kind" | "id">): RecordModel | undefined {
  const sources = sessionCache()?.get(refKey(ref));
  return sources && (sources.rich || sources.typed) ? mergeSources(sources) : undefined;
}

// The fullest version of this row's record the session holds, else the row.
export function heldRecord(model: RecordModel): RecordModel {
  const key = cacheKeyOf(model);
  const sources = key ? sessionCache()?.get(key) : undefined;
  return (sources && mergeSources(sources)) || model;
}
