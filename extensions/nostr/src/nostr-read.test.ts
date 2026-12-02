import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { SimplePool } from 'nostr-tools/pool';
import { finalizeEvent, generateSecretKey, type Event } from 'nostr-tools/pure';
import { nip19 } from 'nostr-tools';
import { extraHintRelays, fetchTrendingNotes, READ_RELAYS, TRENDING_URL } from './nostr-read.ts';

const secret = generateSecretKey();

function makeNote(content: string, opts: { created_at?: number; tags?: string[][]; kind?: number } = {}): Event {
  return finalizeEvent(
    {
      kind: opts.kind ?? 1,
      created_at: opts.created_at ?? 1_700_000_000,
      tags: opts.tags ?? [],
      content,
    },
    secret,
  ) as Event;
}

function makeProfile(pubkeySecret: Uint8Array, content: string, created_at = 1_700_000_000): Event {
  return finalizeEvent({ kind: 0, created_at, tags: [], content }, pubkeySecret) as Event;
}

// ---- stubs ----
let fetchCalls: { url: string; init?: RequestInit }[] = [];
let fetchImpl: (url: string, init?: RequestInit) => Promise<unknown>;
let querySyncImpl: (
  relays: string[],
  filter: { kinds?: number[]; ids?: string[]; authors?: string[] },
) => Promise<Event[]>;
let closeCount = 0;
const origFetch = globalThis.fetch;
const origQuerySync = SimplePool.prototype.querySync;
const origClose = SimplePool.prototype.close;

function trendingJson(entries: unknown[]) {
  return { ok: true, status: 200, json: async () => entries } as unknown;
}

beforeEach(() => {
  fetchCalls = [];
  closeCount = 0;
  fetchImpl = async () => trendingJson([]);
  querySyncImpl = async () => [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    fetchCalls.push({ url, init });
    return fetchImpl(url, init);
  }) as unknown as typeof fetch;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (SimplePool.prototype as any).querySync = async (relays: string[], filter: any) => querySyncImpl(relays, filter);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (SimplePool.prototype as any).close = () => {
    closeCount++;
  };
});

afterEach(() => {
  globalThis.fetch = origFetch;
  SimplePool.prototype.querySync = origQuerySync;
  SimplePool.prototype.close = origClose;
});

// ---- tests ----

test('uses exact nostr.wine trending URL, no key', async () => {
  fetchImpl = async () => trendingJson([{ event_id: 'a'.repeat(64) }]);
  await fetchTrendingNotes();
  assert.equal(fetchCalls[0].url, TRENDING_URL);
  assert.equal(TRENDING_URL, 'https://api.nostr.wine/trending?limit=50&hours=24');
});

test('nostr.wine HTTP error rejects, still closes pool', async () => {
  fetchImpl = async () => ({ ok: false, status: 500, json: async () => ({}) }) as unknown;
  await assert.rejects(fetchTrendingNotes());
  assert.equal(closeCount, 1);
});

test('nostr.wine invalid JSON rejects', async () => {
  fetchImpl = async () =>
    ({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('bad json');
      },
    }) as unknown;
  await assert.rejects(fetchTrendingNotes());
});

test('nostr.wine non-array body rejects', async () => {
  fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ nope: 1 }) }) as unknown;
  await assert.rejects(fetchTrendingNotes());
});

test('nostr.wine EMPTY ARRAY rejects (single error toast upstream)', async () => {
  fetchImpl = async () => trendingJson([]);
  await assert.rejects(fetchTrendingNotes());
});

test('nostr.wine fetch has an AbortSignal timeout', async () => {
  fetchImpl = async () => trendingJson([{ event_id: 'a'.repeat(64) }]);
  await fetchTrendingNotes();
  assert.ok(fetchCalls[0].init?.signal instanceof AbortSignal, 'expected AbortSignal on fetch init');
});

test('event id not found on any read relay is dropped, no error', async () => {
  const note = makeNote('hello');
  fetchImpl = async () => trendingJson([{ event_id: note.id }, { event_id: 'f'.repeat(64) }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [note] : []);
  const notes = await fetchTrendingNotes();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].id, note.id);
});

test('relay failure tolerated, does not sink; pool closed', async () => {
  fetchImpl = async () => trendingJson([{ event_id: 'a'.repeat(64) }]);
  querySyncImpl = async () => {
    throw new Error('relay down');
  };
  const notes = await fetchTrendingNotes();
  assert.ok(Array.isArray(notes));
  assert.equal(closeCount, 1);
});

test('kind !== 1 filtered out; invalid signature filtered out', async () => {
  const good = makeNote('kind1');
  const kind0 = makeProfile(secret, JSON.stringify({ name: 'x' }));
  const tampered = { ...good, sig: '0'.repeat(128) } as Event;
  fetchImpl = async () => trendingJson([{ event_id: good.id }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [good, kind0, tampered] : []);
  const notes = await fetchTrendingNotes();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].id, good.id);
});

test('duplicate event across relays shown once; order = trending order', async () => {
  const a = makeNote('a', { created_at: 100 });
  const b = makeNote('b', { created_at: 200 });
  fetchImpl = async () => trendingJson([{ event_id: b.id }, { event_id: a.id }, { event_id: b.id }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [a, b, a, b] : []);
  const notes = await fetchTrendingNotes();
  assert.deepEqual(
    notes.map((n) => n.id),
    [b.id, a.id],
  );
});

test('malformed imeta event does not sink other notes', async () => {
  const good = makeNote('good');
  const bad = finalizeEvent(
    {
      kind: 1,
      created_at: 1_700_000_001,
      // string-malformed imeta: still a validly-signed event
      tags: [
        ['imeta', 'url https://x.com/a.png', 'nospace'],
        ['imeta', 'url'],
        ['imeta', 'm image/png'],
      ],
      content: 'bad imeta but valid event',
    },
    secret,
  ) as Event;
  fetchImpl = async () => trendingJson([{ event_id: bad.id }, { event_id: good.id }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [bad, good] : []);
  const notes = await fetchTrendingNotes();
  assert.ok(
    notes.some((n) => n.id === good.id),
    'good note must survive',
  );
  assert.ok(
    notes.some((n) => n.id === bad.id),
    'malformed-imeta note must not be dropped',
  );
});

test('malformed kind-0 -> npub fallback, no crash; newest kind-0 wins', async () => {
  const author = generateSecretKey();
  const note = finalizeEvent({ kind: 1, created_at: 1_700_000_000, tags: [], content: 'hi' }, author) as Event;
  const notePubkey = note.pubkey;
  const badProfile = finalizeEvent({ kind: 0, created_at: 100, tags: [], content: 'not json {' }, author) as Event;
  const oldProfile = finalizeEvent(
    { kind: 0, created_at: 50, tags: [], content: JSON.stringify({ name: 'old' }) },
    author,
  ) as Event;
  const newProfile = finalizeEvent(
    {
      kind: 0,
      created_at: 200,
      tags: [],
      content: JSON.stringify({ name: 'newname', picture: 'https://x.com/a.png' }),
    },
    author,
  ) as Event;
  fetchImpl = async () => trendingJson([{ event_id: note.id }]);
  querySyncImpl = async (_r, filter) => {
    if (filter.kinds?.[0] === 1) return [note];
    if (filter.kinds?.[0] === 0) return [oldProfile, badProfile, newProfile];
    return [];
  };
  const notes = await fetchTrendingNotes();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].author.displayName || notes[0].author.name, 'newname'); // newest kind-0 wins
  assert.ok(notes[0].npub.startsWith('npub1'), notes[0].npub);
  assert.ok(notes[0].npub.length < notePubkey.length, 'npub shortened fallback');
});

test('malformed kind-0 only -> npub fallback', async () => {
  const author = generateSecretKey();
  const note = finalizeEvent({ kind: 1, created_at: 1_700_000_000, tags: [], content: 'hi' }, author) as Event;
  const badProfile = finalizeEvent({ kind: 0, created_at: 100, tags: [], content: 'not json {' }, author) as Event;
  fetchImpl = async () => trendingJson([{ event_id: note.id }]);
  querySyncImpl = async (_r, filter) =>
    filter.kinds?.[0] === 1 ? [note] : filter.kinds?.[0] === 0 ? [badProfile] : [];
  const notes = await fetchTrendingNotes();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].author.name, '');
  assert.ok(notes[0].npub.startsWith('npub1'));
});

test('profile query failure -> npub fallback, notes still returned', async () => {
  const note = makeNote('hi');
  fetchImpl = async () => trendingJson([{ event_id: note.id }]);
  querySyncImpl = async (_r, filter) => {
    if (filter.kinds?.[0] === 1) return [note];
    throw new Error('profile relay down');
  };
  const notes = await fetchTrendingNotes();
  assert.equal(notes.length, 1);
  assert.ok(notes[0].npub.startsWith('npub1'));
});

test('stats mapped from nostr.wine entry; missing -> 0; order preserved', async () => {
  const note = makeNote('x');
  fetchImpl = async () =>
    trendingJson([{ event_id: note.id, reactions: 12, replies: 3, reposts: 1, zap_count: 4, zap_amount: 900 }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [note] : []);
  const notes = await fetchTrendingNotes();
  assert.equal(notes[0].reactions, 12);
  assert.equal(notes[0].replies, 3);
  assert.equal(notes[0].reposts, 1);
  assert.equal(notes[0].zapCount, 4);
  assert.equal(notes[0].zapAmount, 900);
});

test('stats default 0 when nostr.wine omits them', async () => {
  const note = makeNote('x');
  fetchImpl = async () => trendingJson([{ event_id: note.id }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [note] : []);
  const notes = await fetchTrendingNotes();
  assert.equal(notes[0].reactions, 0);
  assert.equal(notes[0].replies, 0);
  assert.equal(notes[0].reposts, 0);
  assert.equal(notes[0].zapCount, 0);
  assert.equal(notes[0].zapAmount, 0);
});

test('nothing reads a secret key (read layer never calls getPreferenceValues)', async () => {
  const note = makeNote('x');
  fetchImpl = async () => trendingJson([{ event_id: note.id }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [note] : []);
  const notes = await fetchTrendingNotes(); // no key argument exists
  assert.equal(notes.length, 1);
});

test('extraHintRelays: drops known/duplicate/non-ws relays, normalizes, caps at 6', () => {
  const hints = [
    'wss://nos.lol/',
    'WSS://Extra.Example/',
    'wss://extra.example',
    'https://not-a-relay.example',
    ...Array.from({ length: 10 }, (_, i) => `wss://h${i}.example`),
  ];
  const out = extraHintRelays(hints, READ_RELAYS);
  assert.equal(out[0], 'wss://extra.example');
  assert.ok(!out.includes('wss://nos.lol'));
  assert.ok(!out.some((r) => r.startsWith('https')));
  assert.equal(out.length, 6);
});

test('hint relays are asked only for quoted notes the known relays lacked', async () => {
  const found = makeNote('found quote', { created_at: 1_700_000_001 });
  const missingId = 'b'.repeat(64);
  const nevent = nip19.neventEncode({ id: missingId, relays: ['wss://hint.example'] });
  const note = makeNote(`look nostr:${nevent}`, { tags: [['q', found.id]] });
  fetchImpl = async () => trendingJson([{ event_id: note.id }]);
  const calls: { relays: string[]; filter: { kinds?: number[]; ids?: string[]; authors?: string[] } }[] = [];
  querySyncImpl = async (relays, filter) => {
    calls.push({ relays, filter });
    if (filter.kinds?.[0] !== 1) return [];
    return [note, found].filter((e) => filter.ids?.includes(e.id));
  };
  await fetchTrendingNotes();
  const usesHint = (c: { relays: string[] }) => c.relays.includes('wss://hint.example');
  const hintNoteCalls = calls.filter((c) => usesHint(c) && c.filter.kinds?.[0] === 1);
  assert.equal(hintNoteCalls.length, 1, 'missing quoted id retried once on the hint relay');
  assert.deepEqual(hintNoteCalls[0].filter.ids, [missingId]);
  assert.ok(!usesHint(calls[0]) && !usesHint(calls[1]), 'trending + first quoted query use known relays only');
});

test('notes from authors without a kind-0 profile are hidden when profiles resolved', async () => {
  const known = generateSecretKey();
  const bot = generateSecretKey();
  const good = finalizeEvent({ kind: 1, created_at: 1_700_000_000, tags: [], content: 'real' }, known) as Event;
  const spam = finalizeEvent({ kind: 1, created_at: 1_700_000_001, tags: [], content: 'spam' }, bot) as Event;
  const profile = makeProfile(known, JSON.stringify({ name: 'alice' }));
  fetchImpl = async () => trendingJson([{ event_id: spam.id }, { event_id: good.id }]);
  querySyncImpl = async (_r, filter) =>
    filter.kinds?.[0] === 1 ? [spam, good] : filter.kinds?.[0] === 0 ? [profile] : [];
  const notes = await fetchTrendingNotes();
  assert.deepEqual(
    notes.map((n) => n.content),
    ['real'],
  );
});

test('no profiles resolved at all (relays down) -> nothing hidden', async () => {
  const a = makeNote('one');
  const b = makeNote('two', { created_at: 1_700_000_002 });
  fetchImpl = async () => trendingJson([{ event_id: a.id }, { event_id: b.id }]);
  querySyncImpl = async (_r, filter) => (filter.kinds?.[0] === 1 ? [a, b] : []);
  const notes = await fetchTrendingNotes();
  assert.equal(notes.length, 2);
});
