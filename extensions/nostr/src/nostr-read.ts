import { SimplePool, useWebSocketImplementation } from 'nostr-tools/pool';
import { verifyEvent, type Event } from 'nostr-tools/pure';
import WebSocket from 'ws';
import {
  extractMedia,
  nostrRefRelayHints,
  parseProfile,
  referencedEventIds,
  referencedPubkeysInContent,
  renderBody,
  replyTargetId,
  shortNpub,
  type Profile,
  type QuotedNote,
  type ReplyRef,
  type TrendingNote,
} from './nostr-content.ts';

useWebSocketImplementation(WebSocket);

export const TRENDING_URL = 'https://api.nostr.wine/trending?limit=50&hours=24';

// hardcoded public read relays (no user input). Avoid paid/auth relays (e.g. the nostr.wine relay 403s reads)
// and dead/stalling ones (relay.nostr.band, user.kindpag.es): querySync waits the full maxWait for any relay without EOSE.
export const READ_RELAYS = ['wss://relay.primal.net', 'wss://nos.lol', 'wss://relay.damus.io', 'wss://nostr.mom'];
export const PROFILE_RELAYS = [
  'wss://purplepag.es',
  'wss://relay.primal.net',
  'wss://nos.lol',
  'wss://relay.damus.io',
  'wss://nostr.mom',
  'wss://relay.snort.social',
];

const FETCH_TIMEOUT_MS = 8000;
const MAX_WAIT_MS = 6000;
// relay hints come from note content/tags (author-chosen, often slow or dead): only asked for quoted notes
// the known relays didn't have, few of them, briefly; a stalled relay otherwise holds a query for MAX_WAIT_MS
const HINT_MAX_WAIT_MS = 2500;
const MAX_HINT_RELAYS = 6;

type TrendingEntry = {
  event_id?: unknown;
  reactions?: unknown;
  replies?: unknown;
  reposts?: unknown;
  zap_count?: unknown;
  zap_amount?: unknown;
};

export async function fetchTrendingNotes(): Promise<TrendingNote[]> {
  const pool = new SimplePool();
  let hintRelays: string[] = []; // hoisted so `finally` can close them
  try {
    const entries = await fetchTrendingEntries();

    const ids: string[] = [];
    const seenIds = new Set<string>();
    for (const e of entries) {
      const id = typeof e.event_id === 'string' ? e.event_id : '';
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      ids.push(id);
    }
    if (ids.length === 0) return [];

    const events = await queryEvents(pool, { kinds: [1], ids }, READ_RELAYS);
    const byId = new Map<string, Event>();
    for (const ev of events) {
      try {
        if (ev.kind !== 1 || !safeVerify(ev) || byId.has(ev.id)) continue; // first per id wins
        byId.set(ev.id, ev);
      } catch {
        continue; // a malformed event can't sink the rest
      }
    }

    const noteEvents = ids.map((id) => byId.get(id)).filter((ev): ev is Event => !!ev);
    const relayHints = new Set<string>();
    for (const ev of noteEvents) for (const r of nostrRefRelayHints(ev.content ?? '', ev.tags)) relayHints.add(r);

    // ---- quoted / embedded kind-1 notes (NIP-18 + nostr:note/nevent) ----
    const quotedIds = new Set<string>();
    for (const ev of noteEvents)
      for (const qid of referencedEventIds(ev.tags, ev.content ?? '')) if (!byId.has(qid)) quotedIds.add(qid); // trending ones are loaded
    const quotedById = new Map<string, Event>();
    hintRelays = extraHintRelays(relayHints, [...READ_RELAYS, ...PROFILE_RELAYS]);
    if (quotedIds.size > 0) {
      const qEvents = await queryEvents(pool, { kinds: [1], ids: [...quotedIds] }, READ_RELAYS);
      const found = new Set(qEvents.map((e) => e.id));
      const missing = [...quotedIds].filter((id) => !found.has(id));
      if (missing.length > 0 && hintRelays.length > 0) {
        qEvents.push(...(await queryEvents(pool, { kinds: [1], ids: missing }, hintRelays, HINT_MAX_WAIT_MS)));
      }
      for (const ev of qEvents) {
        try {
          if (ev.kind !== 1 || !safeVerify(ev) || quotedById.has(ev.id)) continue;
          quotedById.set(ev.id, ev);
        } catch {
          continue;
        }
      }
    }

    // ---- profiles: collect every referenced pubkey ----
    const pubkeys = new Set<string>();
    for (const ev of noteEvents) {
      pubkeys.add(ev.pubkey);
      for (const p of referencedPubkeysInContent(ev.content ?? '')) pubkeys.add(p);
      for (const p of pubkeysFromTags(ev.tags)) pubkeys.add(p);
      const rt = replyTargetId(ev.tags);
      if (rt) {
        const target = byId.get(rt) ?? quotedById.get(rt);
        if (target) pubkeys.add(target.pubkey);
      }
    }
    for (const ev of quotedById.values()) pubkeys.add(ev.pubkey);
    const profiles = await queryProfiles(pool, [...pubkeys]);

    const profileNames = new Map<string, string>();
    for (const [pk, prof] of profiles) {
      const name = prof.displayName || prof.name;
      if (name) profileNames.set(pk, name);
    }
    const authorName = (pk: string): string => profileNames.get(pk) ?? shortNpub(pk);

    // ---- assemble ----
    const notes: TrendingNote[] = [];
    const statsById = new Map(entries.map((e) => [String(e.event_id ?? ''), e]));
    // hide authors with no kind-0 profile anywhere: in practice these are bot accounts gaming the trending
    // list (live check: 3 profile-less accounts posted 26 of 49 trending notes, two with identical text).
    // Only when the profile lookup worked at all, so a relay outage never empties the feed.
    const hideProfileless = profiles.size > 0;
    for (const id of ids) {
      const ev = byId.get(id);
      if (!ev) continue; // not found on any read relay
      if (hideProfileless && !profiles.has(ev.pubkey)) continue;
      const stats = statsById.get(id) ?? {};
      try {
        const { images, videos } = extractMedia(ev);
        notes.push({
          id: ev.id,
          pubkey: ev.pubkey,
          createdAt: ev.created_at,
          content: ev.content,
          rawContent: ev.content,
          reactions: num(stats.reactions),
          replies: num(stats.replies),
          reposts: num(stats.reposts),
          zapCount: num(stats.zap_count),
          zapAmount: num(stats.zap_amount),
          images,
          videos,
          author: profiles.get(ev.pubkey) ?? { name: '', displayName: '' },
          npub: shortNpub(ev.pubkey),
          body: renderBody(ev.content ?? '', profileNames),
          quoted: buildQuoted(ev, byId, quotedById, profileNames),
          replyTo: buildReplyTo(ev, byId, quotedById, authorName),
        });
      } catch {
        continue; // one bad event can't sink the rest
      }
    }
    return notes; // order = trending order
  } finally {
    try {
      pool.close([...new Set([...READ_RELAYS, ...PROFILE_RELAYS, ...hintRelays])]);
    } catch {
      // ignore close errors
    }
  }
}

function pubkeysFromTags(tags: string[][]): string[] {
  const pks = new Set<string>();
  for (const tag of tags ?? []) {
    if (!Array.isArray(tag)) continue;
    if (tag[0] === 'p' && typeof tag[1] === 'string') pks.add(tag[1].toLowerCase());
    if (tag[0] === 'q' && typeof tag[3] === 'string') pks.add(tag[3].toLowerCase()); // NIP-18 quoted author
    if (tag[0] === 'e' && typeof tag[4] === 'string') pks.add(tag[4].toLowerCase()); // NIP-10 e author
  }
  return [...pks];
}

function buildReplyTo(
  ev: Event,
  byId: Map<string, Event>,
  quotedById: Map<string, Event>,
  authorName: (pk: string) => string,
): ReplyRef | null {
  const id = replyTargetId(ev.tags);
  if (!id) return null;
  const target = byId.get(id) ?? quotedById.get(id);
  // the fetched target is authoritative; else the selected NIP-10 e tag's author field. Not the first p tag:
  // threaded replies mention several people, so it can name an unrelated participant.
  const eTag = (ev.tags ?? []).find(
    (t) => Array.isArray(t) && t[0] === 'e' && typeof t[1] === 'string' && t[1].toLowerCase() === id,
  );
  const eTagAuthor = typeof eTag?.[4] === 'string' && /^[0-9a-f]{64}$/i.test(eTag[4]) ? eTag[4] : null;
  const pubkey = (target?.pubkey ?? eTagAuthor)?.toLowerCase() ?? null;
  return {
    id,
    pubkey,
    authorName: pubkey ? authorName(pubkey) : null,
    npub: pubkey ? shortNpub(pubkey) : null,
  };
}

function buildQuoted(
  ev: Event,
  byId: Map<string, Event>,
  quotedById: Map<string, Event>,
  profileNames: Map<string, string>,
): QuotedNote[] {
  const ids = referencedEventIds(ev.tags, ev.content ?? '');
  const out: QuotedNote[] = [];
  for (const qid of ids) {
    const q = quotedById.get(qid) ?? byId.get(qid); // a quoted note can itself be trending
    if (!q) continue;
    try {
      const { images, videos } = extractMedia(q);
      out.push({
        id: q.id,
        pubkey: q.pubkey,
        npub: shortNpub(q.pubkey),
        authorName: profileNames.get(q.pubkey) ?? shortNpub(q.pubkey),
        body: renderBody(q.content ?? '', profileNames),
        images,
        videos,
        createdAt: q.created_at,
      });
    } catch {
      continue;
    }
  }
  return out;
}

function normRelay(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

const PRIVATE_HOST_RE = /(^|\.)(localhost|local|internal|lan|home\.arpa|intranet|corp)$/;

/**
 * Hint relays are chosen by note authors, so only connect to public TLS relays: `wss://` with a dotted hostname,
 * never an IP literal or a local/intranet name. Otherwise a note could make the reader's machine contact private
 * services (localhost, LAN, cloud metadata endpoints).
 */
export function isPublicRelayUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'wss:' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host.includes(':') || host.startsWith('[')) return false; // single-label or IPv6
  if (/^[\d.]+$/.test(host) || /^0x/i.test(host)) return false; // IPv4 literal (incl. odd encodings)
  return !PRIVATE_HOST_RE.test(host);
}

/** public hint relays not already among `known`, deduped, capped at MAX_HINT_RELAYS */
export function extraHintRelays(hints: Iterable<string>, known: string[]): string[] {
  const seen = new Set(known.map(normRelay));
  const out: string[] = [];
  for (const h of hints) {
    const n = normRelay(h);
    if (!isPublicRelayUrl(n) || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
    if (out.length >= MAX_HINT_RELAYS) break;
  }
  return out;
}

function safeVerify(ev: Event): boolean {
  try {
    return verifyEvent(ev);
  } catch {
    return false; // nostr-tools can throw on malformed events
  }
}

async function fetchTrendingEntries(): Promise<TrendingEntry[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(TRENDING_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`trending source ${res.status}`);
    const raw: unknown = await res.json();
    if (!Array.isArray(raw)) throw new Error('trending source returned invalid data');
    if (raw.length === 0) throw new Error('trending source returned no entries');
    return raw as TrendingEntry[];
  } finally {
    clearTimeout(timer);
  }
}

async function queryEvents(
  pool: SimplePool,
  filter: { kinds: number[]; ids: string[] },
  relays: string[],
  maxWait = MAX_WAIT_MS,
): Promise<Event[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // hard cap: maxWait doesn't cover the websocket connect, so a dead relay can overrun it
  const cap = new Promise<Event[]>((resolve) => (timer = setTimeout(() => resolve([]), maxWait + 500)));
  try {
    return await Promise.race([pool.querySync(relays, filter, { maxWait }), cap]);
  } catch {
    return []; // relay failure tolerated
  } finally {
    clearTimeout(timer);
  }
}

// profiles come from the known profile relays only: in live testing, hint relays never added a name
// that purplepag.es & co. lacked, but cost seconds of waiting on relays that don't answer
async function queryProfiles(pool: SimplePool, pubkeys: string[]): Promise<Map<string, Profile>> {
  const map = new Map<string, Profile>();
  if (pubkeys.length === 0) return map;
  const relays = [...new Set([...PROFILE_RELAYS, ...READ_RELAYS])];
  try {
    const events = await pool.querySync(relays, { kinds: [0], authors: pubkeys }, { maxWait: MAX_WAIT_MS });
    const newest = new Map<string, Event>();
    for (const ev of events) {
      if (ev.kind !== 0) continue;
      const prev = newest.get(ev.pubkey);
      if (!prev || ev.created_at > prev.created_at) newest.set(ev.pubkey, ev);
    }
    for (const [pubkey, ev] of newest) map.set(pubkey, parseProfile(ev.content));
  } catch {
    // profile failure -> npub fallback
  }
  return map;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
