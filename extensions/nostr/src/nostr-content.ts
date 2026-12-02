import { nip19 } from 'nostr-tools';

export type NostrEvent = {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
};

export type Profile = {
  name: string;
  displayName: string;
  picture?: string;
  nip05?: string;
};

export type Media = { url: string; type: 'image' | 'video' };

export type TrendingNote = {
  id: string;
  pubkey: string;
  createdAt: number;
  content: string;
  reactions: number;
  replies: number;
  reposts: number;
  zapCount: number;
  zapAmount: number;
  images: string[];
  videos: string[];
  author: Profile;
  npub: string;
  /** cleaned markdown body: media URLs removed, nostr refs resolved/stripped */
  body?: string;
  /** embedded quoted / quoted-repost notes (NIP-18 + nostr:note/nevent) */
  quoted?: QuotedNote[];
  /** NIP-10 reply target */
  replyTo?: ReplyRef | null;
  /** original raw content (for copy); `content` kept too */
  rawContent?: string;
};

export type QuotedNote = {
  id: string;
  pubkey: string;
  npub: string;
  authorName: string;
  body: string;
  images: string[];
  videos: string[];
  createdAt: number;
};

export type ReplyRef = {
  id: string;
  pubkey: string | null;
  authorName: string | null;
  npub: string | null;
};

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico']);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv', 'm4v', 'avi', 'm3u8']);

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const NOSTR_REF_RE = /nostr:[a-z0-9]+/gi;
const HEX64_RE = /^[0-9a-f]{64}$/i;
const TRAILING_PUNCT_RE = /[.,;:!?)\]}'"»…]+$/;

// ---------- profile ----------

export function parseProfile(content: string): Profile {
  const empty: Profile = { name: '', displayName: '' };
  try {
    const raw: unknown = JSON.parse(content);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return empty;
    const o = raw as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name : '';
    const displayName =
      (typeof o.display_name === 'string' && o.display_name) ||
      (typeof o.displayName === 'string' && o.displayName) ||
      name;
    const pictureRaw = typeof o.picture === 'string' ? o.picture : undefined;
    const picture = pictureRaw && isHttpUrl(pictureRaw) ? pictureRaw : undefined;
    const nip05 = typeof o.nip05 === 'string' && o.nip05 ? o.nip05 : undefined;
    return { name, displayName, picture, nip05 };
  } catch {
    return empty;
  }
}

/** full npub1… for copying; falls back to the input if it isn't 64-hex */
export function fullNpub(pubkey: string): string {
  if (!HEX64_RE.test(pubkey)) return pubkey;
  try {
    return nip19.npubEncode(pubkey.toLowerCase());
  } catch {
    return pubkey;
  }
}

export function shortNpub(pubkey: string): string {
  if (!HEX64_RE.test(pubkey)) return pubkey;
  try {
    const npub = nip19.npubEncode(pubkey.toLowerCase());
    return `${npub.slice(0, 10)}…${npub.slice(-4)}`;
  } catch {
    return pubkey;
  }
}

// ---------- media ----------

export function extractMedia(event: { content: string; tags: string[][] }): { images: string[]; videos: string[] } {
  const images: string[] = [];
  const videos: string[] = [];
  const seen = new Set<string>();

  const add = (rawUrl: string, hint?: Media['type']) => {
    const url = rawUrl.replace(TRAILING_PUNCT_RE, '');
    if (!isHttpUrl(url)) return;
    const type = hint ?? classifyUrl(url);
    if (!type) return;
    if (seen.has(url)) return;
    seen.add(url);
    (type === 'image' ? images : videos).push(url);
  };

  for (const match of (event.content ?? '').matchAll(URL_RE)) add(match[0]);

  for (const tag of event.tags ?? []) {
    if (!Array.isArray(tag) || tag[0] !== 'imeta') continue;
    const fields = new Map<string, string>();
    for (let i = 1; i < tag.length; i++) {
      if (typeof tag[i] !== 'string') continue; // malformed imeta entry can't crash parsing
      const space = tag[i].indexOf(' ');
      if (space === -1) continue;
      fields.set(tag[i].slice(0, space), tag[i].slice(space + 1));
    }
    const url = fields.get('url');
    if (!url) continue;
    const m = (fields.get('m') ?? '').toLowerCase();
    const hint: Media['type'] | undefined = m.startsWith('image/')
      ? 'image'
      : m.startsWith('video/')
        ? 'video'
        : undefined;
    add(url, hint);
  }

  return { images, videos };
}

function classifyUrl(url: string): Media['type'] | undefined {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return undefined;
  }
  const dot = pathname.lastIndexOf('.');
  if (dot === -1) return undefined;
  const ext = pathname.slice(dot + 1).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (VIDEO_EXTS.has(ext)) return 'video';
  return undefined;
}

function isHttpUrl(s: string): boolean {
  return /^https?:\/\//i.test(s);
}

// ---------- text ----------

export function noteTitle(content: string, max = 80): string {
  const cleaned = (content ?? '').replace(URL_RE, ' ').replace(NOSTR_REF_RE, ' ');
  for (const line of cleaned.split('\n')) {
    const t = line.trim();
    if (t) return truncate(t.replace(/\s+/g, ' '), max);
  }
  return '(no content)';
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
}

// ---------- links ----------

export function noteWebUrl(id: string, pubkey?: string): string {
  try {
    const ref =
      pubkey && HEX64_RE.test(pubkey) ? nip19.neventEncode({ id, author: pubkey.toLowerCase() }) : nip19.noteEncode(id);
    return `https://njump.me/${ref}`;
  } catch {
    return `https://njump.me/${id}`;
  }
}

// ---------- nostr references (NIP-19 / NIP-27) ----------

export type NostrRefType = 'npub' | 'nprofile' | 'note' | 'nevent' | 'naddr';
export type NostrRef = {
  entity: string; // bech32 without 'nostr:' prefix
  type: NostrRefType;
  pubkey?: string; // for npub / nprofile / nevent-author
  id?: string; // for note / nevent
  relays: string[]; // relay hints from nprofile / nevent / naddr
  name?: string;
};

const NOSTR_REF_FULL_RE = /nostr:(n(?:pub|profile|ote|event|addr)1[023456789acdefghjklmnpqrstuvwxyz]+)/gi;

export function extractNostrRefs(content: string): NostrRef[] {
  const refs: NostrRef[] = [];
  for (const m of (content ?? '').matchAll(NOSTR_REF_FULL_RE)) {
    const ref = decodeNostrRef(m[1]);
    if (ref) refs.push(ref);
  }
  return refs;
}

export function decodeNostrRef(entity: string): NostrRef | null {
  try {
    const decoded = nip19.decode(entity);
    const relays: string[] = [];
    switch (decoded.type) {
      case 'npub':
        return { entity, type: 'npub', pubkey: decoded.data, relays };
      case 'nprofile': {
        const d = decoded.data as { pubkey: string; relays?: string[] };
        return { entity, type: 'nprofile', pubkey: d.pubkey, relays: (d.relays ?? []).filter(isHttpishWs) };
      }
      case 'note':
        return { entity, type: 'note', id: decoded.data, relays };
      case 'nevent': {
        const d = decoded.data as { id: string; relays?: string[]; author?: string };
        return { entity, type: 'nevent', id: d.id, pubkey: d.author, relays: (d.relays ?? []).filter(isHttpishWs) };
      }
      case 'naddr': {
        const d = decoded.data as { pubkey: string; relays?: string[] };
        return { entity, type: 'naddr', pubkey: d.pubkey, relays: (d.relays ?? []).filter(isHttpishWs) };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

function isHttpishWs(s: unknown): s is string {
  return typeof s === 'string' && /^wss?:\/\//i.test(s);
}

/** ids of embedded kind-1 events referenced via `q` tag or nostr:note/nevent */
export function referencedEventIds(tags: string[][], content: string): string[] {
  const ids = new Set<string>();
  for (const tag of tags ?? []) {
    if (!Array.isArray(tag)) continue;
    if (tag[0] === 'q' && typeof tag[1] === 'string' && HEX64_RE.test(tag[1])) ids.add(tag[1].toLowerCase());
    // embedded event refs in q relays etc ignored; content handled below
  }
  for (const ref of extractNostrRefs(content ?? '')) {
    if ((ref.type === 'note' || ref.type === 'nevent') && ref.id && HEX64_RE.test(ref.id))
      ids.add(ref.id.toLowerCase());
  }
  return [...ids];
}

/** NIP-10 reply target id from `e` tags */
export function replyTargetId(tags: string[][]): string | null {
  const eTags = (tags ?? []).filter(
    (t) => Array.isArray(t) && t[0] === 'e' && typeof t[1] === 'string' && HEX64_RE.test(t[1]),
  );
  if (eTags.length === 0) return null;
  const reply = eTags.find((t) => (t[3] ?? '').toLowerCase() === 'reply');
  if (reply) return reply[1].toLowerCase();
  const root = eTags.find((t) => (t[3] ?? '').toLowerCase() === 'root');
  // NIP-10: a lone root marker on a direct reply is the target; otherwise last e tag
  if (root && eTags.length === 1) return root[1].toLowerCase();
  if (!eTags.some((t) => t[3])) return eTags[eTags.length - 1][1].toLowerCase(); // deprecated positional
  return root ? root[1].toLowerCase() : eTags[eTags.length - 1][1].toLowerCase();
}

/** pubkeys referenced in content via nostr:npub/nostr:nprofile */
export function referencedPubkeysInContent(content: string): string[] {
  const pks = new Set<string>();
  for (const ref of extractNostrRefs(content ?? '')) {
    if ((ref.type === 'npub' || ref.type === 'nprofile') && ref.pubkey && HEX64_RE.test(ref.pubkey))
      pks.add(ref.pubkey.toLowerCase());
  }
  return [...pks];
}

/** relay hints carried inside nostr:nprofile/nostr:nevent refs */
export function nostrRefRelayHints(content: string, tags: string[][]): string[] {
  const relays = new Set<string>();
  for (const ref of extractNostrRefs(content ?? '')) for (const r of ref.relays) relays.add(r);
  for (const tag of tags ?? []) {
    if (!Array.isArray(tag)) continue;
    if (tag[0] === 'q' && typeof tag[2] === 'string' && isHttpishWs(tag[2])) relays.add(tag[2]);
    if (tag[0] === 'e' && typeof tag[2] === 'string' && isHttpishWs(tag[2])) relays.add(tag[2]);
    if (tag[0] === 'p' && typeof tag[2] === 'string' && isHttpishWs(tag[2])) relays.add(tag[2]);
  }
  return [...relays];
}

export function stripMediaUrls(content: string): string {
  return (content ?? '').replace(URL_RE, (m) => {
    const url = m.replace(TRAILING_PUNCT_RE, '');
    return classifyUrl(url) ? '' : m;
  });
}

export function stripNostrRefs(content: string): string {
  return (content ?? '').replace(NOSTR_REF_FULL_RE, '');
}

/**
 * Render note body as markdown: drop media URLs (rendered separately),
 * drop embedded event refs (rendered as quotes), resolve nostr:npub/nprofile
 * to `@name`. `profileNames` maps hex pubkey -> display name.
 */
export function renderBody(content: string, profileNames: Map<string, string> = new Map()): string {
  let out = stripMediaUrls(content ?? '');
  // embedded event refs removed (quotes rendered separately)
  out = out.replace(NOSTR_REF_FULL_RE, (_full, entity: string) => {
    const ref = decodeNostrRef(entity);
    if (!ref) return '';
    if (ref.type === 'note' || ref.type === 'nevent' || ref.type === 'naddr') return '';
    // profile refs -> @name
    if (ref.pubkey) {
      const name = profileNames.get(ref.pubkey.toLowerCase());
      return name ? `@${name}` : `@${shortNpub(ref.pubkey)}`;
    }
    return '';
  });
  // collapse whitespace left behind, trim blank lines
  return out
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, '').replace(/^[ \t]+/g, (x) => (x.length ? ' ' : x)))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---------- markdown ----------

export function statsLine(n: TrendingNote): string {
  return [
    plural(n.reactions, 'reaction'),
    plural(n.replies, 'reply', 'replies'),
    plural(n.reposts, 'repost'),
    plural(n.zapCount, 'zap'),
  ].join(' · ');
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function buildNoteMarkdown(n: TrendingNote): string {
  const authorName = n.author.displayName || n.author.name || n.npub;
  const lines: string[] = [];

  const nip05 = n.author.nip05 ? ` · ${n.author.nip05}` : '';
  lines.push(`**${authorName}**${nip05}`, `\`${n.npub}\``, '');

  // NIP-10 reply indicator
  if (n.replyTo) {
    const who = n.replyTo.authorName || (n.replyTo.npub ? n.replyTo.npub : '') || 'another note';
    lines.push(`_↳ replying to ${who.startsWith('@') ? who : '@' + who}_`, '');
  }

  // image-only / empty notes: no placeholder link, just media (rendered below)
  const body = (n.body ?? renderBody(n.content ?? '')).trim();
  if (body) lines.push(body, '');

  for (const img of n.images) lines.push(`![](${img})`, '');
  for (const vid of n.videos) lines.push(`[▶ Video](${vid})`, '');

  // NIP-18 quoted / embedded notes
  for (const q of n.quoted ?? []) lines.push(renderQuoted(q), '');

  lines.push('---', '', statsLine(n), '', `[View on njump.me](${noteWebUrl(n.id, n.pubkey)})`);

  return lines.join('\n');
}

function renderQuoted(q: QuotedNote): string {
  const name = q.authorName || q.npub;
  const inner: string[] = [`**${name}** \`${q.npub}\``];
  if (q.body.trim()) inner.push('', q.body.trim());
  for (const img of q.images) inner.push('', `![](${img})`);
  for (const vid of q.videos) inner.push('', `[▶ Video](${vid})`);
  return inner
    .join('\n')
    .split('\n')
    .map((l) => `> ${l}`.trimEnd())
    .join('\n');
}
