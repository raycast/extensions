// Pure search / filter / rank logic for patchbay key metadata.
// No Raycast imports here so it can be unit tested with `node:test`.

export interface KeyMeta {
  id: string;
  provider: string;
  label: string | null;
  purpose: string | null;
  env: string | null;
  scopes: string[];
  created_at: string | null;
  expires_at: string | null;
  endpoint: string | null;
  last4: string;
  source: string | null;
}

export interface ParsedQuery {
  env: string[];
  provider: string[];
  expDays: number | null;
  terms: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function str(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

function nonEmpty(value: unknown): string | null {
  const s = str(value);
  return s && s.trim() !== "" ? s : null;
}

/** Turns whatever `pb key list --json` printed into well-formed metadata, dropping entries without an id. */
export function normalizeKeys(raw: unknown): KeyMeta[] {
  if (!Array.isArray(raw)) {
    throw new TypeError("pb key list --json did not return a JSON array");
  }
  const out: KeyMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const id = nonEmpty(r.id);
    if (!id) continue;
    out.push({
      id,
      provider: nonEmpty(r.provider) ?? "unknown",
      label: nonEmpty(r.label),
      purpose: nonEmpty(r.purpose),
      env: nonEmpty(r.env),
      scopes: Array.isArray(r.scopes) ? r.scopes.map(str).filter((s): s is string => !!s) : [],
      created_at: nonEmpty(r.created_at),
      expires_at: nonEmpty(r.expires_at),
      endpoint: nonEmpty(r.endpoint),
      last4: str(r.last4) ?? "",
      source: nonEmpty(r.source),
    });
  }
  return out;
}

/**
 * Parses the search bar text.
 * - `env:<X>` substring match on env
 * - `p:<X>` / `provider:<X>` substring match on provider
 * - `exp:<days>` expiring within N days (already expired included)
 * - anything else is a free-text word
 * Tokens with an empty value (e.g. while still typing `env:`) are ignored.
 */
export function parseQuery(text: string): ParsedQuery {
  const q: ParsedQuery = { env: [], provider: [], expDays: null, terms: [] };
  for (const token of text.trim().split(/\s+/)) {
    if (token) applyToken(q, token);
  }
  return q;
}

function applyToken(q: ParsedQuery, token: string): void {
  const m = /^(env|p|provider|exp):(.*)$/i.exec(token);
  if (!m) {
    q.terms.push(token.toLowerCase());
    return;
  }
  const key = m[1].toLowerCase();
  const value = m[2];
  if (value === "") return;
  if (key === "env") {
    q.env.push(value.toLowerCase());
  } else if (key === "p" || key === "provider") {
    q.provider.push(value.toLowerCase());
  } else {
    applyExpiry(q, token, value);
  }
}

function applyExpiry(q: ParsedQuery, token: string, value: string): void {
  const days = Number(value);
  if (Number.isFinite(days) && days >= 0) {
    q.expDays = q.expDays === null ? days : Math.min(q.expDays, days);
  } else {
    q.terms.push(token.toLowerCase());
  }
}

function parseTime(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** Whole days until expiry (negative when already expired), or null when there is no valid expiry. */
export function daysUntilExpiry(key: KeyMeta, now: number): number | null {
  const t = parseTime(key.expires_at);
  if (t === null) return null;
  return (t - now) / DAY_MS;
}

export function matchesQuery(key: KeyMeta, q: ParsedQuery, now: number): boolean {
  const env = (key.env ?? "").toLowerCase();
  const provider = key.provider.toLowerCase();

  if (q.env.some((e) => !env.includes(e))) return false;
  if (q.provider.some((p) => !provider.includes(p))) return false;

  if (q.expDays !== null) {
    const days = daysUntilExpiry(key, now);
    if (days === null || days > q.expDays) return false;
  }

  if (q.terms.length > 0) {
    const haystack = [key.id, key.label, key.env, key.provider, key.purpose]
      .filter((s): s is string => !!s)
      .join("\n")
      .toLowerCase();
    if (q.terms.some((t) => !haystack.includes(t))) return false;
  }
  return true;
}

/** Lower is better: 0 exact env, 1 env prefix, 2 id prefix, 3 the rest. */
export function rankKey(key: KeyMeta, q: ParsedQuery): number {
  const needles = [...q.env, ...q.terms];
  if (needles.length === 0) return 3;
  const env = (key.env ?? "").toLowerCase();
  const id = key.id.toLowerCase();
  if (env && needles.includes(env)) return 0;
  if (env && needles.some((n) => env.startsWith(n))) return 1;
  if (needles.some((n) => id.startsWith(n))) return 2;
  return 3;
}

function compareId(a: KeyMeta, b: KeyMeta): number {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

export function filterAndRank(keys: KeyMeta[], text: string, now: number = Date.now()): KeyMeta[] {
  const q = parseQuery(text);
  return keys
    .filter((k) => matchesQuery(k, q, now))
    .map((k) => ({ k, rank: rankKey(k, q) }))
    .sort((a, b) => a.rank - b.rank || compareId(a.k, b.k))
    .map(({ k }) => k);
}

/** Env names (case-insensitive) used by more than one key. */
export function duplicateEnvs(keys: KeyMeta[]): Set<string> {
  const counts = new Map<string, number>();
  for (const k of keys) {
    if (!k.env) continue;
    const e = k.env.toLowerCase();
    counts.set(e, (counts.get(e) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, n]) => n > 1).map(([e]) => e));
}

/** Subtitle: label, or purpose first when another key shares this env name so they can be told apart. */
export function subtitleFor(key: KeyMeta, dupes: Set<string>): string | undefined {
  const shared = !!key.env && dupes.has(key.env.toLowerCase());
  const value = shared ? (key.purpose ?? key.label) : (key.label ?? key.purpose);
  return value ?? undefined;
}

export type ExpiryState = { kind: "none" } | { kind: "expired" | "soon" | "ok"; date: Date; days: number };

export function expiryState(key: KeyMeta, now: number = Date.now(), warnDays = 14): ExpiryState {
  const t = parseTime(key.expires_at);
  if (t === null) return { kind: "none" };
  const days = (t - now) / DAY_MS;
  const date = new Date(t);
  if (days < 0) return { kind: "expired", date, days };
  if (days <= warnDays) return { kind: "soon", date, days };
  return { kind: "ok", date, days };
}
