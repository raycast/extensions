import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseProfile,
  fullNpub,
  shortNpub,
  extractMedia,
  noteTitle,
  truncate,
  noteWebUrl,
  buildNoteMarkdown,
  statsLine,
  type TrendingNote,
} from './nostr-content.ts';

// ---------- parseProfile ----------

test('parseProfile: valid kind-0 with name, display_name, picture, nip05', () => {
  const p = parseProfile(
    JSON.stringify({
      name: 'alice',
      display_name: 'Alice A',
      picture: 'https://example.com/a.png',
      nip05: 'alice@example.com',
    }),
  );
  assert.equal(p.name, 'alice');
  assert.equal(p.displayName, 'Alice A'); // display_name preferred
  assert.equal(p.picture, 'https://example.com/a.png');
  assert.equal(p.nip05, 'alice@example.com');
});

test('parseProfile: displayName falls back to name', () => {
  const p = parseProfile(JSON.stringify({ name: 'bob' }));
  assert.equal(p.displayName, 'bob');
});

test('parseProfile: invalid JSON -> empty', () => {
  const p = parseProfile('not json {');
  assert.equal(p.name, '');
  assert.equal(p.displayName, '');
  assert.equal(p.picture, undefined);
});

test('parseProfile: non-http picture dropped', () => {
  const p = parseProfile(JSON.stringify({ name: 'x', picture: 'data:image/png;base64,AAAA' }));
  assert.equal(p.picture, undefined);
});

test('parseProfile: never throws on non-object', () => {
  assert.equal(parseProfile('"just a string"').name, '');
  assert.equal(parseProfile('null').name, '');
  assert.equal(parseProfile('').name, '');
});

// ---------- shortNpub ----------

test('fullNpub: 64-hex -> full npub1 (copyable, no ellipsis); non-hex passthrough', () => {
  const npub = fullNpub('a'.repeat(64));
  assert.equal(npub, nip19.npubEncode('a'.repeat(64)));
  assert.ok(!npub.includes('…'));
  assert.equal(fullNpub('not-hex'), 'not-hex');
});

test('shortNpub: 64-hex -> shortened npub1', () => {
  const npub = shortNpub('a'.repeat(64));
  assert.ok(npub.startsWith('npub1'), `expected npub1, got ${npub}`);
  assert.ok(npub.length < 'npub1'.length + 64, 'expected shortened output');
  assert.ok(npub.includes('…'), 'expected ellipsis');
});

test('shortNpub: non-hex passthrough', () => {
  assert.equal(shortNpub('not-hex'), 'not-hex');
  assert.equal(shortNpub(''), '');
});

// ---------- extractMedia ----------

test('extractMedia: image URL in content', () => {
  const { images, videos } = extractMedia({ content: 'look https://x.com/a/pic.PNG nice', tags: [] });
  assert.deepEqual(images, ['https://x.com/a/pic.PNG']);
  assert.deepEqual(videos, []);
});

test('extractMedia: video URL in content', () => {
  const { videos } = extractMedia({ content: 'watch https://x.com/clip.mp4', tags: [] });
  assert.deepEqual(videos, ['https://x.com/clip.mp4']);
});

test('extractMedia: query + fragment ignored for extension', () => {
  const { images } = extractMedia({ content: 'https://x.com/a.jpg?width=800#frag', tags: [] });
  assert.deepEqual(images, ['https://x.com/a.jpg?width=800#frag']);
});

test('extractMedia: trailing punctuation stripped', () => {
  const { images } = extractMedia({ content: '(https://x.com/a.png).', tags: [] });
  assert.deepEqual(images, ['https://x.com/a.png']);
});

test('extractMedia: NIP-92 imeta image + video', () => {
  const { images, videos } = extractMedia({
    content: 'no urls here',
    tags: [
      ['imeta', 'url https://x.com/i.png', 'm image/png'],
      ['imeta', 'url https://x.com/v.mp4', 'm video/mp4'],
      ['p', 'deadbeef'],
    ],
  });
  assert.deepEqual(images, ['https://x.com/i.png']);
  assert.deepEqual(videos, ['https://x.com/v.mp4']);
});

test('extractMedia: dedupe across content + imeta', () => {
  const { images } = extractMedia({
    content: 'https://x.com/a.png',
    tags: [['imeta', 'url https://x.com/a.png', 'm image/png']],
  });
  assert.deepEqual(images, ['https://x.com/a.png']);
});

test('extractMedia: plain non-media URL not included', () => {
  const { images, videos } = extractMedia({ content: 'read https://example.com/article', tags: [] });
  assert.deepEqual(images, []);
  assert.deepEqual(videos, []);
});

// ---------- noteTitle ----------

test('noteTitle: first non-empty line', () => {
  assert.equal(noteTitle('\n\nhello world\nsecond line'), 'hello world');
});

test('noteTitle: media + nostr refs stripped', () => {
  assert.equal(noteTitle('https://x.com/a.png nostr:note1abc hello'), 'hello');
});

test('noteTitle: empty -> (no content)', () => {
  assert.equal(noteTitle('   \n https://x.com/a.png '), '(no content)');
  assert.equal(noteTitle(''), '(no content)');
});

test('noteTitle: truncated', () => {
  const t = noteTitle('x'.repeat(200), 20);
  assert.ok(t.length <= 20, `len ${t.length}`);
  assert.ok(t.endsWith('…'));
});

// ---------- truncate ----------

test('truncate', () => {
  assert.equal(truncate('hello', 10), 'hello');
  assert.equal(truncate('hello world', 5), 'hell…');
});

// ---------- noteWebUrl ----------

test('noteWebUrl: https njump.me', () => {
  const id = 'a'.repeat(64);
  assert.ok(noteWebUrl(id).startsWith('https://njump.me/'));
  assert.ok(noteWebUrl(id, 'b'.repeat(64)).startsWith('https://njump.me/nevent1'));
  assert.ok(noteWebUrl(id).startsWith('https://njump.me/note1'));
});

// ---------- statsLine ----------

test('statsLine', () => {
  const n = baseNote();
  n.reactions = 12;
  n.replies = 3;
  n.reposts = 1;
  n.zapCount = 4;
  const s = statsLine(n);
  assert.ok(s.includes('12'), s);
  assert.ok(s.includes('3'), s);
  assert.ok(s.includes('1'), s);
  assert.ok(s.includes('4'), s);
});

// ---------- buildNoteMarkdown ----------

test('buildNoteMarkdown: author, content, inline image, video link; no <video; avatar not full-width', () => {
  const n = baseNote();
  n.content = 'hello **world**';
  n.images = ['https://x.com/a.png'];
  n.videos = ['https://x.com/v.mp4'];
  n.author = { name: 'alice', displayName: 'Alice', picture: 'https://x.com/av.png' };
  const md = buildNoteMarkdown(n);
  assert.ok(md.includes('Alice'), 'author name');
  assert.ok(!md.includes('![Alice](https://x.com/av.png)'), 'avatar not full-width markdown');
  assert.ok(md.includes('hello **world**'), 'content');
  assert.ok(md.includes('![](https://x.com/a.png)') || md.includes('https://x.com/a.png'), 'inline image');
  assert.ok(md.includes('https://x.com/v.mp4'), 'video link');
  assert.ok(!md.includes('<video'), 'no inline video tag');
});

// ---------- helpers ----------

function baseNote(): TrendingNote {
  return {
    id: 'a'.repeat(64),
    pubkey: 'b'.repeat(64),
    createdAt: 1_700_000_000,
    content: '',
    reactions: 0,
    replies: 0,
    reposts: 0,
    zapCount: 0,
    zapAmount: 0,
    images: [],
    videos: [],
    author: { name: 'alice', displayName: 'alice' },
    npub: 'npub1example',
  };
}

test('extractMedia: malformed imeta entries do not throw', () => {
  const ev = {
    content: '',
    tags: [
      ['imeta', 'url https://x.com/a.png', 123 as unknown as string],
      ['imeta', null as unknown as string],
      ['imeta', 'url https://x.com/b.png', 'nospace'],
      ['imeta', 'url', 'm image/png'],
    ],
  };
  assert.doesNotThrow(() => extractMedia(ev));
  const { images } = extractMedia(ev);
  assert.ok(images.includes('https://x.com/a.png'), JSON.stringify(images));
  assert.ok(images.includes('https://x.com/b.png'), JSON.stringify(images));
});

// ---------- nostr refs (NIP-19/27) ----------
import { nip19 } from 'nostr-tools';
import {
  extractNostrRefs,
  referencedEventIds,
  replyTargetId,
  referencedPubkeysInContent,
  renderBody,
  stripMediaUrls,
} from './nostr-content.ts';

const PK_A = 'a'.repeat(64);
const PK_B = 'b'.repeat(64);
const ID = 'c'.repeat(64);

test('extractNostrRefs: npub + nprofile + note + nevent; invalid ignored', () => {
  const npub = nip19.npubEncode(PK_A);
  const nprofile = nip19.nprofileEncode({ pubkey: PK_B, relays: ['wss://relay.example'] });
  const note = nip19.noteEncode(ID);
  const nevent = nip19.neventEncode({ id: ID, relays: ['wss://r.example'], author: PK_A });
  const refs = extractNostrRefs(`hi nostr:${npub} nostr:${nprofile} nostr:${note} nostr:${nevent} nostr:npub1invalid`);
  const types = refs.map((r) => r.type).sort();
  assert.deepEqual(types, ['nevent', 'note', 'nprofile', 'npub']);
  const prof = refs.find((r) => r.type === 'nprofile')!;
  assert.equal(prof.pubkey, PK_B);
  assert.ok(prof.relays.includes('wss://relay.example'));
  const ev = refs.find((r) => r.type === 'nevent')!;
  assert.equal(ev.id, ID);
  assert.equal(ev.pubkey, PK_A);
  assert.ok(ev.relays.includes('wss://r.example'));
});

test('referencedPubkeysInContent resolves nostr:npub + nostr:nprofile', () => {
  const npub = nip19.npubEncode(PK_A);
  const nprofile = nip19.nprofileEncode({ pubkey: PK_B });
  const pks = referencedPubkeysInContent(`see nostr:${npub} and nostr:${nprofile}`);
  assert.ok(pks.includes(PK_A));
  assert.ok(pks.includes(PK_B));
});

test('referencedEventIds: q tag + nostr:note + nostr:nevent', () => {
  const note = nip19.noteEncode(ID);
  const nevent = nip19.neventEncode({ id: 'd'.repeat(64) });
  const ids = referencedEventIds([['q', ID, 'wss://r', PK_A]], `quote nostr:${note} nostr:${nevent}`);
  assert.ok(ids.includes(ID));
  assert.ok(ids.includes('d'.repeat(64)));
});

test('replyTargetId NIP-10 markers + positional + none', () => {
  assert.equal(
    replyTargetId([
      ['e', PK_A, '', 'root'],
      ['e', PK_B, '', 'reply'],
    ]),
    PK_B,
  ); // reply marker wins
  assert.equal(replyTargetId([['e', PK_A, '', 'root']]), PK_A); // lone root = target
  assert.equal(
    replyTargetId([
      ['e', PK_A],
      ['e', PK_B],
    ]),
    PK_B,
  ); // deprecated positional: last e
  assert.equal(replyTargetId([['p', PK_A]]), null);
  assert.equal(replyTargetId([]), null);
});

test('stripMediaUrls removes image/video URLs, keeps other links', () => {
  assert.equal(stripMediaUrls('look https://x.com/a.png nice'), 'look  nice');
  assert.equal(stripMediaUrls('https://x.com/a.mp4'), '');
  assert.equal(stripMediaUrls('read https://example.com/a keep'), 'read https://example.com/a keep');
});

test('renderBody: media URLs removed; image-only -> empty', () => {
  assert.equal(renderBody('https://x.com/a.png'), '');
  assert.equal(renderBody('hello https://x.com/a.png world'), 'hello  world');
});

test('renderBody: nostr:npub/nprofile -> @name; note/nevent stripped', () => {
  const npub = nip19.npubEncode(PK_A);
  const nprofile = nip19.nprofileEncode({ pubkey: PK_B });
  const note = nip19.noteEncode(ID);
  const names = new Map([
    [PK_A, 'alice'],
    [PK_B, 'bob'],
  ]);
  assert.ok(renderBody(`hi nostr:${npub}`, names).includes('@alice'));
  assert.ok(renderBody(`hi nostr:${nprofile}`, names).includes('@bob'));
  assert.ok(!renderBody(`x nostr:${note}`, names).includes('note1'));
  // unknown name -> @shortened npub, not raw bech32
  const r = renderBody(`hi nostr:${npub}`);
  assert.ok(r.startsWith('hi @npub1'), r);
  assert.ok(!r.includes(npub), r);
});

// ---------- image-only / quoted / reply markdown ----------

test('buildNoteMarkdown: image-only note renders image, no link above, no placeholder', () => {
  const n = baseNote();
  n.content = 'https://x.com/a.png';
  n.body = renderBody(n.content); // ''
  n.images = ['https://x.com/a.png'];
  const md = buildNoteMarkdown(n);
  assert.ok(md.includes('![](https://x.com/a.png)'));
  // raw URL not printed as text above the image
  const beforeImage = md.split('![](https://x.com/a.png)')[0];
  assert.ok(!beforeImage.includes('https://x.com/a.png'), beforeImage);
  assert.ok(!md.includes('_(no content)_'));
});

test('buildNoteMarkdown: quoted note rendered as blockquote', () => {
  const n = baseNote();
  n.quoted = [
    {
      id: ID,
      pubkey: PK_B,
      npub: 'npub1x',
      authorName: 'bob',
      body: 'quoted text',
      images: [],
      videos: [],
      createdAt: 1,
    },
  ];
  const md = buildNoteMarkdown(n);
  assert.ok(md.includes('> **bob**'), md);
  assert.ok(md.includes('> quoted text') || md.includes('quoted text'), md);
});

test('buildNoteMarkdown: NIP-10 reply indicator', () => {
  const n = baseNote();
  n.replyTo = { id: ID, pubkey: PK_A, authorName: 'alice', npub: 'npub1x' };
  const md = buildNoteMarkdown(n);
  assert.ok(md.includes('replying to'), md);
  assert.ok(md.includes('alice'), md);
});
