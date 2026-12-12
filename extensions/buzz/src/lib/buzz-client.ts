import { randomUUID } from "node:crypto";
import { buildNip98Header, decryptFromSelf, getPublicKeyHex, signEvent } from "./nostr";
import { normalizeRelayUrl } from "./relay-url";
import { getThreadReference, isThreadReply } from "./threading";
import { parseOpenedChannelId } from "./dm-response";
import { newestPerAuthor, profileName, shortenPubkey } from "./directory";
import { PAST_EXPIRY, statusTextProblem } from "./status-text";
import { isMarkedUnread, parseReadState, type ReadState } from "./read-state";
import { countUnread, isBetweenAgents, mentionsMe, readThrough, threadsToCheck, type UnreadContext } from "./unread";
import type {
  Channel,
  DirectMessage,
  Filter,
  Listing,
  Mention,
  Message,
  MessagePage,
  NostrEvent,
  PageCursor,
  RecentConversation,
  UnreadChannel,
  UnreadListing,
  UserStatus,
} from "./types";

/** Fetch multiple of the requested limit, since replies are filtered out after the query. */
const OVER_FETCH = 4;
/** The relay's documented maximum results per filter. */
const RELAY_MAX_RESULTS = 500;
/**
 * How many pages `queryAll` will walk before stopping. It exists to bound a
 * misbehaving relay, not to describe workspace size: 40 pages is 20,000
 * kind:39000 events, and a walk that hits it reports itself incomplete rather
 * than presenting what it has as the whole list.
 */
const MAX_PAGES = 40;
/**
 * The same bound for unread messages, per batch of channels: 2,000 messages. A
 * count that size has made its point, and somebody is waiting for the answer.
 */
const MAX_UNREAD_PAGES = 4;
/** The most conversations the relay puts in one channel window. */
const WINDOW_MAX_RESULTS = 200;
/** The most channels the relay lets one request name. */
const MAX_VALUES_PER_FILTER = 128;

/** An ordinary chat message. */
const KIND_MESSAGE = 9;
/** A message an agent posted, with its text inside a JSON envelope. */
const KIND_AGENT_MESSAGE = 40002;
/**
 * The kinds shown as messages. Buzz also renders 40008, a code diff; it is left
 * out on purpose, because a raw patch is not readable text in a list row.
 */
const MESSAGE_KINDS = [KIND_MESSAGE, KIND_AGENT_MESSAGE];
/** What counts as unread: every message Buzz shows, so diffs (40008) as well. */
const UNREAD_KINDS = [...MESSAGE_KINDS, 40008];
/** Replacement text for the message its `e` tag names. */
const KIND_MESSAGE_EDIT = 40003;
/** The relay's reply totals for the message its `e` tag names, in a channel window. */
const KIND_THREAD_SUMMARY = 39005;
/** Closes every channel window, so its absence means the relay has no windows. */
const KIND_WINDOW_BOUNDS = 39006;
/** The relay's record of the DM conversations one person has closed. */
const KIND_DM_VISIBILITY = 30622;

/** The longest people search the relay's name search takes, in characters. */
const MAX_PROFILE_SEARCH_LENGTH = 100;

export class RelayError extends Error {
  /** `status` is the HTTP status of an answer that refused the request. */
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "RelayError";
  }
}

/**
 * The value of the first tag with the given name. A tag is only usable when it
 * is an array carrying a string value: live Buzz DM events genuinely contain
 * valueless tags such as `["private"]`, and a relay is free to send a tag as a
 * bare string, which would otherwise be indexed character by character
 * (`"private"[0] === "p"`). Either shape must not shadow the real tag.
 */
function tagValue(event: NostrEvent, name: string): string | undefined {
  const tag = event.tags.find((t) => Array.isArray(t) && t[0] === name && typeof t[1] === "string");
  return tag?.[1];
}

/**
 * Whether a kind:39000 channel-metadata event is a Buzz DM conversation
 * rather than an ordinary channel. Verified empirically against a live
 * relay: a DM is not its own event kind, it is a 39000 event carrying a
 * `["t","dm"]` tag. `listChannels` uses this to exclude DMs from the channel
 * list; `listDirectMessages` uses it to find them. The tag's value matters as
 * much as its name: a channel carrying an ordinary topic tag such as
 * `["t","announcements"]` is not a DM and must stay in the channel list.
 */
function isDmChannel(event: NostrEvent): boolean {
  return event.kind === 39000 && event.tags.some((tag) => Array.isArray(tag) && tag[0] === "t" && tag[1] === "dm");
}

function hasParticipant(event: NostrEvent, pubkey: string): boolean {
  return event.tags.some((tag) => Array.isArray(tag) && tag[0] === "p" && tag[1] === pubkey);
}

/** Everyone in a DM conversation but us. */
function otherParticipants(event: NostrEvent, me: string): string[] {
  return event.tags
    .filter((tag) => Array.isArray(tag) && tag[0] === "p" && typeof tag[1] === "string" && tag[1] !== me)
    .map((tag) => tag[1]);
}

/** A conversation goes by the names of the people in it. */
function conversationName(participants: string[], names: Map<string, string>): string {
  return participants.map((pk) => names.get(pk) ?? shortenPubkey(pk)).join(", ") || "Direct message";
}

function isArchived(event: NostrEvent): boolean {
  return tagValue(event, "archived") === "true";
}

/** The items in groups small enough for one request each. */
function batched<T>(items: T[]): T[][] {
  return Array.from({ length: Math.ceil(items.length / MAX_VALUES_PER_FILTER) }, (_, i) =>
    items.slice(i * MAX_VALUES_PER_FILTER, (i + 1) * MAX_VALUES_PER_FILTER),
  );
}

function toChannel(event: NostrEvent): Channel {
  return {
    id: tagValue(event, "d") ?? "",
    name: tagValue(event, "name") ?? "",
    about: tagValue(event, "about"),
  };
}

/**
 * The readable text of a message of the given kind. An agent message is a JSON
 * object with the text under `content`; anything else found there is shown as
 * it is, which is what Buzz's timeline does, rather than hidden.
 */
function messageText(kind: number, content: string): string {
  if (kind !== KIND_AGENT_MESSAGE) return content;
  try {
    const envelope = JSON.parse(content) as { content?: unknown } | null;
    return typeof envelope?.content === "string" ? envelope.content : content;
  } catch {
    return content;
  }
}

/** `names` holds the profile names that are known; anyone else goes by their key. */
function toMessage(event: NostrEvent, names: Map<string, string>): Message {
  return {
    id: event.id,
    author: event.pubkey,
    authorName: names.get(event.pubkey) ?? shortenPubkey(event.pubkey),
    content: messageText(event.kind, event.content),
    createdAt: event.created_at,
    channelId: tagValue(event, "h") ?? "",
    replyCount: 0,
  };
}

/** The events without those the relay sent twice, which would be duplicate list keys. */
function uniqueEvents(events: NostrEvent[]): NostrEvent[] {
  return [...new Map(events.map((event) => [event.id, event])).values()];
}

/**
 * How many replies a thread summary reports. The whole thread's total comes
 * first, as in the Buzz app; `reply_count` is only the direct replies. A summary
 * that cannot be read counts as none rather than failing the list.
 */
function summaryReplyCount(summary: NostrEvent): number {
  try {
    const totals = JSON.parse(summary.content) as { descendant_count?: unknown; reply_count?: unknown };
    const usable = [totals.descendant_count, totals.reply_count].find((n) => Number.isInteger(n) && (n as number) >= 0);
    return (usable as number | undefined) ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Where the page after this channel window starts, from the event that closes
 * it. Only that event knows: a page can be short and still have more after it.
 * One that cannot be read ends the list rather than failing it.
 */
function olderPage(bounds: NostrEvent): PageCursor | undefined {
  try {
    const { has_more, next_cursor } = JSON.parse(bounds.content) as {
      has_more?: unknown;
      next_cursor?: { created_at?: unknown; id?: unknown } | null;
    };
    const { created_at, id } = next_cursor ?? {};
    if (has_more !== true || typeof created_at !== "number" || typeof id !== "string") return undefined;
    return { until: created_at, before_id: id };
  } catch {
    return undefined;
  }
}

/**
 * Newest first, with the id as a tie-break so the order is total. Without the
 * tie-break, two messages sharing a `created_at` (Buzz stamps whole seconds)
 * order arbitrarily, and the one that survives a `limit` boundary flips between
 * refreshes. It is also the order in which Buzz decides which edit of a message
 * is the current one.
 */
function newestFirst(a: NostrEvent, b: NostrEvent): number {
  return b.created_at - a.created_at || a.id.localeCompare(b.id);
}

/**
 * These messages with the content of their latest edit among `found`, whatever
 * else that holds. Buzz never changes a message: an edit is a separate event,
 * the relay goes on returning the original, and each client puts the two
 * together.
 *
 * Who may edit what is checked by the relay when it accepts the edit (the
 * author, or the person who owns the agent that wrote it), so it is not checked
 * again here.
 */
function applyEdits(events: NostrEvent[], found: NostrEvent[]): NostrEvent[] {
  const latest = new Map<string | undefined, string>();
  // Oldest first, so that the newest edit of a message is the one left.
  for (const edit of found
    .filter((event) => event.kind === KIND_MESSAGE_EDIT)
    .sort(newestFirst)
    .reverse()) {
    latest.set(tagValue(edit, "e"), edit.content);
  }
  return events.map((event) => ({ ...event, content: latest.get(event.id) ?? event.content }));
}

/**
 * Nostr treats kinds 10000-19999 as replaceable and 30000-39999 as
 * parameterized-replaceable: the relay keeps only the newest event per
 * coordinate. Kind 0 (metadata) and kind 3 (contacts) are also replaceable,
 * but this client never publishes either, so only the two numeric ranges it
 * actually writes into are handled here rather than pretending to be
 * exhaustive over the whole spec.
 */
function isReplaceableKind(kind: number): boolean {
  return (kind >= 10000 && kind <= 19999) || (kind >= 30000 && kind <= 39999);
}

function replaceableDTag(tags: string[][]): string {
  return tags.find((t) => t[0] === "d")?.[1] ?? "";
}

function replaceableCoordinate(kind: number, tags: string[][]): string {
  return `${kind}:${replaceableDTag(tags)}`;
}

/**
 * Last `created_at` (in seconds) this process has published for a given
 * replaceable coordinate. Module-level rather than a `BuzzClient` field: the
 * Set Status command's "apply" and "clear" affordances each call
 * `getClient()` in src/lib/preferences.ts, which mints a fresh `BuzzClient`
 * per action, so an instance field would not see both calls.
 *
 * Why this exists: the relay (crates/buzz-db/src/event.rs in block/buzz)
 * breaks a created_at tie on a replaceable coordinate by keeping the event
 * with the LOWEST id ("canonical NIP-16 ordering"), so two replaceable
 * publishes that land in the same wall-clock second are a coin flip on
 * whose sha256 sorts lower. `signEvent` stamps `Math.floor(Date.now() /
 * 1000)`, so a set-then-clear within the same second could silently lose.
 *
 * This map alone is not enough, because it dies with the Raycast command
 * process: several publishes in one second push created_at seconds into the
 * future, and a fresh process a second later would stamp a LOWER created_at,
 * which the relay discards while still answering "accepted". So the map is
 * only the cheap in-process floor; `BuzzClient.publishSigned` also reads the
 * event the relay currently stores for the coordinate and stamps strictly
 * above that. Both floors are combined in `nextCreatedAt`.
 */
const lastReplaceableCreatedAt = new Map<string, number>();

/**
 * The created_at to stamp on an outgoing event: now for an ordinary kind, and
 * for a replaceable one, strictly greater than both the last value this
 * process used for the coordinate and `storedCreatedAt` (the created_at the
 * relay currently holds there, when it could be read).
 */
function nextCreatedAt(kind: number, tags: string[][], storedCreatedAt?: number): number {
  const now = Math.floor(Date.now() / 1000);
  if (!isReplaceableKind(kind)) return now;
  const key = replaceableCoordinate(kind, tags);
  const floors = [now];
  const last = lastReplaceableCreatedAt.get(key);
  if (last !== undefined) floors.push(last + 1);
  if (storedCreatedAt !== undefined) floors.push(storedCreatedAt + 1);
  const createdAt = Math.max(...floors);
  lastReplaceableCreatedAt.set(key, createdAt);
  return createdAt;
}

/** Test-only: forget all tracked replaceable-coordinate clock state. */
export function __resetReplaceableClock(): void {
  lastReplaceableCreatedAt.clear();
}

/**
 * Test-only: expose the monotonic created_at calculation directly, so tests
 * can exercise coordinate isolation (e.g. two different `d` tags on the same
 * kind) without adding a public `BuzzClient` method just to pick one.
 */
export function __nextReplaceableCreatedAt(kind: number, tags: string[][], storedCreatedAt?: number): number {
  return nextCreatedAt(kind, tags, storedCreatedAt);
}

/**
 * Relays that answered they have no name search. Module-level because Send
 * Message searches on every key and `getClient()` makes a client each time, so
 * a field would not stop the next key from asking again. Closing the command
 * forgets it, which is how an upgraded relay gets noticed.
 */
const relaysWithoutProfileSearch = new Set<string>();

/** Test-only: forget which relays have no name search. */
export function __resetProfileSearch(): void {
  relaysWithoutProfileSearch.clear();
}

/**
 * The newer of two events, treating an unusable `created_at` as older than any
 * real timestamp. A plain `b.created_at > a.created_at` comparison is false
 * against a missing or NaN timestamp, so an event carrying junk would win over
 * a valid newer one purely by arriving first.
 */
function newerEvent(a: NostrEvent, b: NostrEvent): NostrEvent {
  if (!Number.isFinite(b.created_at)) return a;
  if (!Number.isFinite(a.created_at)) return b;
  return b.created_at > a.created_at ? b : a;
}

async function readRelayError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return "";
    try {
      const data = JSON.parse(text) as { error?: unknown };
      if (typeof data.error === "string") return data.error.slice(0, 200);
    } catch {
      // body was not JSON; fall through to the raw text
    }
    return text.slice(0, 200);
  } catch {
    return "";
  }
}

export class BuzzClient {
  private readonly relayUrl: string;
  private readonly secretKey: Uint8Array;

  constructor(relayUrl: string, secretKey: Uint8Array) {
    this.relayUrl = normalizeRelayUrl(relayUrl);
    this.secretKey = secretKey;
  }

  async query(filters: Filter[]): Promise<NostrEvent[]> {
    const data = await this.post("/query", filters);
    if (!Array.isArray(data)) {
      throw new RelayError("Relay returned an unexpected response to a query");
    }
    return data as NostrEvent[];
  }

  /**
   * Every event matching a filter, paging past the relay's per-query ceiling,
   * plus whether the walk reached the end.
   *
   * This exists because channels and DM conversations are both kind 39000 and
   * are told apart only by a `t` tag, which a Nostr filter cannot express as an
   * exclusion. A single capped query would hand back an arbitrary 500 of the
   * combined set and each caller would then filter that truncated slice.
   *
   * Paging uses Buzz's composite cursor, the same one Buzz desktop uses
   * (`advance_directory_cursor`): after a full page, the next request carries
   * `until` and `before_id` from the page's last event, and the relay resumes
   * strictly after it in `(created_at DESC, id ASC)` order. A timestamp alone
   * cannot do that: a full page sharing one second would come back again.
   *
   * Deduplication by event id across pages stays for relays older than the
   * cursor, which ignore `before_id` and treat `until` as inclusive. On such a
   * relay a full page that adds nothing new ends the walk, and so does
   * `maxPages`; both report `complete: false` so a caller never presents a
   * partial list as the whole one.
   */
  private async queryAll(filter: Filter, maxPages = MAX_PAGES): Promise<{ events: NostrEvent[]; complete: boolean }> {
    const seen = new Set<string>();
    const all: NostrEvent[] = [];
    let cursor: PageCursor | undefined;

    for (let page = 0; page < maxPages; page++) {
      const events = await this.query([{ ...filter, limit: RELAY_MAX_RESULTS, ...cursor }]);

      // Only overlap between pages is deduplicated. What a single page
      // contains is the relay's own answer and is passed through untouched.
      const fresh = page === 0 ? events : events.filter((event) => !seen.has(event.id));
      all.push(...fresh);
      for (const event of events) seen.add(event.id);

      // A short page means the relay had nothing more to give.
      if (events.length < RELAY_MAX_RESULTS) return { events: all, complete: true };
      // A full page carrying nothing new means paging cannot make progress.
      if (fresh.length === 0) return { events: all, complete: false };
      // The relay's own order, not a re-sort: the keyset resumes after this event.
      const last = events[events.length - 1];
      cursor = { until: last.created_at, before_id: last.id };
    }

    return { events: all, complete: false };
  }

  async publish(event: NostrEvent): Promise<{ accepted: boolean; message: string }> {
    const data = (await this.post("/events", event)) as {
      accepted?: boolean;
      message?: string;
    };
    return { accepted: data.accepted ?? false, message: data.message ?? "" };
  }

  async listChannels(): Promise<Listing<Channel>> {
    const { events, complete } = await this.queryAll({ kinds: [39000] });
    // DM conversations are 39000 events too (tagged ["t","dm"]); they are
    // surfaced by listDirectMessages instead, not the regular channel list.
    // A channel with no `d` tag has no usable identifier: it would collide with
    // other such channels as a list key and query messages with an empty h tag.
    // An archived channel is read-only and Buzz keeps it out of its channel
    // list, while the relay still returns it with `["archived","true"]`.
    const items = events
      .filter((event) => !isDmChannel(event) && !isArchived(event))
      .map(toChannel)
      .filter((channel) => channel.id !== "");
    return { items, complete };
  }

  /**
   * The messages that start a conversation in a channel, newest first, each with
   * how many replies its thread has.
   *
   * `fetchedCount` is how many events that was drawn from. It is above zero with
   * no messages only on a relay without channel windows; see
   * `collapsedMessages`. Such a relay gives only the latest messages, so `older`
   * is never set there.
   */
  async getMessages(channelId: string, limit = 50, after?: PageCursor): Promise<MessagePage> {
    const window = await this.query([
      {
        kinds: MESSAGE_KINDS,
        "#h": [channelId],
        limit: Math.min(limit, WINDOW_MAX_RESULTS),
        top_level: true,
        include_summaries: true,
        include_aux: true,
        ...after,
      },
    ]);
    const bounds = window.find((event) => event.kind === KIND_WINDOW_BOUNDS);
    if (!bounds) {
      // The other way of reading has no pages: it would list the latest messages again.
      if (after) throw new RelayError("Relay returned an unexpected response to a query");
      return this.collapsedMessages(channelId, limit);
    }

    const replyCounts = new Map(
      window
        .filter((event) => event.kind === KIND_THREAD_SUMMARY)
        .map((event) => [tagValue(event, "e"), summaryReplyCount(event)]),
    );
    const rows = uniqueEvents(window.filter((event) => MESSAGE_KINDS.includes(event.kind))).sort(newestFirst);
    const names = await this.authorNames(rows);
    return {
      messages: applyEdits(rows, window).map((event) => ({
        ...toMessage(event, names),
        replyCount: replyCounts.get(event.id) ?? 0,
      })),
      fetchedCount: rows.length,
      older: olderPage(bounds),
    };
  }

  /**
   * `getMessages` for a relay without channel windows, collapsed the way Buzz
   * collapses them: thread replies are hidden and counted against their root.
   *
   * The filtering is client-side because a Nostr filter cannot express the
   * absence of a tag, so the relay sends replies regardless. That means asking
   * for `limit` events can yield far fewer after filtering, hence the
   * over-fetch. It is a heuristic: a channel that is mostly replies can still
   * come back short, even to zero: a channel whose fetched window is entirely
   * replies to roots outside that window collapses to an empty `messages` array
   * even though the channel is not empty. `fetchedCount` (the relay's raw event
   * count before the reply filter) is what lets a caller tell that case apart
   * from a truly empty channel, where `fetchedCount` is 0 too.
   */
  private async collapsedMessages(channelId: string, limit: number): Promise<MessagePage> {
    const events = uniqueEvents(
      await this.query([
        { kinds: MESSAGE_KINDS, "#h": [channelId], limit: Math.min(limit * OVER_FETCH, RELAY_MAX_RESULTS) },
      ]),
    );

    const replyCounts = new Map<string, number>();
    for (const event of events) {
      const rootId = getThreadReference(event.tags).rootId;
      if (rootId !== null) {
        replyCounts.set(rootId, (replyCounts.get(rootId) ?? 0) + 1);
      }
    }

    const shown = events
      .filter((event) => !isThreadReply(event.tags))
      .sort(newestFirst)
      .slice(0, limit);
    const [edited, names] = await Promise.all([this.withEdits(shown), this.authorNames(shown)]);
    const messages = edited.map((event) => ({
      ...toMessage(event, names),
      replyCount: replyCounts.get(event.id) ?? 0,
    }));

    return { messages, fetchedCount: events.length };
  }

  async searchMessages(q: string, opts?: { limit?: number }): Promise<Message[]> {
    const events = await this.query([{ search: q, kinds: MESSAGE_KINDS, limit: opts?.limit ?? 50 }]);
    const [edited, names] = await Promise.all([this.withEdits(events.sort(newestFirst)), this.authorNames(events)]);
    return edited.map((event) => toMessage(event, names));
  }

  /**
   * The latest messages that tag us, newest first, read or not. `complete` is
   * false when there are, or may be, older ones.
   *
   * The relay can only be asked for messages carrying our `p` tag, which also
   * finds those that merely credit us as a workflow's owner, and what agents say
   * to each other. Unread ignores both and so does this, so a full page is read
   * to choose from: asking for `limit` would let a busy workflow push real
   * mentions out.
   *
   * Words are not sent to the relay, which looks for our tag only among its best
   * matches for them and so could miss the message being looked for.
   *
   * Any failed lookup fails the list, names included: a list that silently
   * cannot be searched by person would answer "no matches" wrongly.
   */
  async listMentions(limit = 100): Promise<Listing<Mention>> {
    const me = getPublicKeyHex(this.secretKey);
    const found = await this.query([{ kinds: MESSAGE_KINDS, "#p": [me], limit: RELAY_MAX_RESULTS }]);
    const mentions = uniqueEvents(found)
      .filter((event) => event.pubkey !== me && mentionsMe(event, me) && !isBetweenAgents(event))
      .sort(newestFirst);
    const complete = found.length < RELAY_MAX_RESULTS && mentions.length <= limit;
    const shown = mentions.slice(0, limit);

    const channelIds = new Set(shown.map((event) => tagValue(event, "h")).filter((id) => id !== undefined));
    const [edited, described] = await Promise.all([
      this.withEdits(shown),
      // An empty `#d` would not narrow anything down.
      channelIds.size > 0
        ? this.query([{ kinds: [39000], "#d": [...channelIds], limit: RELAY_MAX_RESULTS }])
        : ([] as NostrEvent[]),
    ]);
    const channels = new Map(described.map((event) => [toChannel(event).id, event]));
    const members = described.filter(isDmChannel).flatMap((event) => otherParticipants(event, me));
    const names = await this.lookupProfiles([...new Set([...shown.map((event) => event.pubkey), ...members])]);

    const placeOf = (id: string): string => {
      if (id === "") return "";
      const channel = channels.get(id);
      if (!channel) return `#${id}`;
      if (!isDmChannel(channel)) return `#${toChannel(channel).name || id}`;
      const others = otherParticipants(channel, me);
      // With one other person in it, the sender already says who it is with.
      return others.length > 1 ? `DM with ${conversationName(others, names)}` : "Direct message";
    };
    const items = edited.map((event) => {
      const message = toMessage(event, names);
      return { ...message, place: placeOf(message.channelId) };
    });
    return { items, complete };
  }

  /**
   * The names of the people who wrote these, for lists that are still useful
   * without them: a failed lookup leaves everyone with their shortened key.
   */
  private async authorNames(events: NostrEvent[]): Promise<Map<string, string>> {
    try {
      return await this.lookupProfiles([...new Set(events.map((event) => event.pubkey))]);
    } catch {
      return new Map();
    }
  }

  /**
   * These messages with the content of their latest edit, for a list that came
   * without them; see `applyEdits`. The relay searches the edited text but
   * answers with the original, so search needs this too.
   *
   * A failure is not swallowed: text somebody has since corrected must not be
   * shown as if it were current.
   */
  private async withEdits(events: NostrEvent[]): Promise<NostrEvent[]> {
    if (events.length === 0) return events;
    const edits = await this.query([
      { kinds: [KIND_MESSAGE_EDIT], "#e": events.map((event) => event.id), limit: RELAY_MAX_RESULTS },
    ]);
    return applyEdits(events, edits);
  }

  async sendMessage(channelId: string, content: string): Promise<void> {
    await this.publishSigned({ kind: KIND_MESSAGE, tags: [["h", channelId]], content });
  }

  async react(msgId: string, channelId: string, reaction: string): Promise<void> {
    await this.publishSigned({
      kind: 7,
      tags: [
        ["e", msgId],
        ["h", channelId],
      ],
      content: reaction,
    });
  }

  /**
   * Publish a NIP-38 status. Buzz carries the emoji in a dedicated `emoji`
   * tag, not inside the content: its desktop and mobile clients read
   * `tags.find((t) => t[0] === "emoji")`, so an emoji folded into the text
   * would render as literal characters with no emoji field.
   *
   * Text Buzz would not show is refused here as well as in the form, because a
   * preset saved before the form checked goes straight to this method.
   *
   * `expiresAt` (unix seconds) is when Buzz stops showing it. A moment already
   * gone is refused, since the status would be accepted and never seen.
   */
  async setStatus(text: string, emoji?: string, expiresAt?: number): Promise<void> {
    const trimmedText = text.trim();
    const problem = statusTextProblem(trimmedText);
    if (problem) throw new Error(problem);
    const trimmedEmoji = emoji?.trim() ?? "";
    const tags: string[][] = [["d", "general"]];
    if (trimmedEmoji) {
      tags.push(["emoji", trimmedEmoji]);
    }
    if (expiresAt !== undefined) {
      if (expiresAt <= Date.now() / 1000) throw new Error(PAST_EXPIRY);
      tags.push(["expiration", String(expiresAt)]);
    }
    await this.publishSigned({ kind: 30315, tags, content: trimmedText });
  }

  /**
   * Clear the status. Kind 30315 is parameterized-replaceable, so an event
   * with neither text nor emoji is what Buzz clients read as "no status".
   */
  async clearStatus(): Promise<void> {
    await this.setStatus("");
  }

  /**
   * Read our own NIP-38 status. Returns null when the newest event carries
   * neither text nor emoji, which is how Buzz clients represent "no status",
   * or when it has expired.
   *
   * Buzz 1.x puts an `expiration` tag (unix seconds) on a status by default,
   * and the relay goes on serving the event after that moment, so hiding it is
   * left to each client. With no usable tag the comparison is against NaN,
   * which is false: the status does not expire.
   */
  async getStatus(): Promise<UserStatus | null> {
    const pubkey = getPublicKeyHex(this.secretKey);
    const events = await this.query([{ kinds: [30315], authors: [pubkey], "#d": ["general"], limit: 1 }]);
    if (events.length === 0) return null;
    const newest = events.reduce(newerEvent);
    const expiresAt = Number(tagValue(newest, "expiration"));
    if (expiresAt <= Date.now() / 1000) return null;
    const status: UserStatus = {
      text: newest.content,
      emoji: tagValue(newest, "emoji") ?? "",
      ...(Number.isFinite(expiresAt) ? { expiresAt } : {}),
    };
    return status.text || status.emoji ? status : null;
  }

  // Presence (kind 20001) is WebSocket-only on the relay; the set-presence
  // command is deferred to Tier B. This helper builds the correct event for
  // that future path.
  async setPresence(state: "online" | "away" | "offline"): Promise<void> {
    await this.publishSigned({ kind: 20001, tags: [], content: state });
  }

  /**
   * Display names for the given pubkeys, from their kind:0 profiles. Pubkeys
   * with no profile, or a profile carrying no usable name, are simply absent
   * from the map; callers fall back to a shortened pubkey.
   */
  async lookupProfiles(pubkeys: string[]): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    if (pubkeys.length === 0) return names;

    const events = await this.query([{ kinds: [0], authors: pubkeys }]);
    for (const event of newestPerAuthor(events)) {
      const name = profileName(event.content);
      if (name !== "") names.set(event.pubkey, name);
    }
    return names;
  }

  /**
   * The profiles whose name matches, best match first, or undefined when this
   * relay cannot say: it has no such search (older relays answer 404 or 405), or
   * the query is longer than it takes. The caller then uses NIP-50 search, which
   * matches anything in a profile and so can bury the person being looked for.
   *
   * The relay adds its own signed records (kind 30382) for names a company has
   * verified. Those carry the relay's key rather than the person's, so only the
   * people's own profiles are returned.
   */
  async searchProfiles(query: string, limit: number): Promise<NostrEvent[] | undefined> {
    if ([...query].length > MAX_PROFILE_SEARCH_LENGTH || relaysWithoutProfileSearch.has(this.relayUrl)) {
      return undefined;
    }
    let data: unknown;
    try {
      data = await this.post("/profiles/search", { query, limit });
    } catch (e) {
      if (!(e instanceof RelayError) || (e.status !== 404 && e.status !== 405)) throw e;
      relaysWithoutProfileSearch.add(this.relayUrl);
      return undefined;
    }
    if (!Array.isArray(data)) {
      throw new RelayError("Relay returned an unexpected response to a people search");
    }
    return (data as NostrEvent[]).filter((event) => event.kind === 0);
  }

  /**
   * The DM conversations we are part of. A Buzz DM is a private channel rather
   * than an encrypted envelope: a conversation is a kind:39000 channel-metadata
   * event carrying a `["t","dm"]` tag, one `["p", <participant>]` tag per
   * participant (including us), and a `d` tag that is the channel id messages
   * are then sent into normally, same as any other channel.
   *
   * Kind 41001 was the first hypothesis and is wrong: it was tried against
   * this relay's HTTP bridge with a `#p` filter, with only a `limit`, and
   * with no filter at all, and every variation returned zero events even
   * though the desktop app shows the conversations. Do not restore a 41001
   * query here.
   *
   * The query narrows to our own conversations server-side with `#p` and
   * `#t`. That is not an assumption: both were probed against a live relay,
   * where `{kinds:[39000]}` returned 5 events and `{kinds:[39000],"#p":[me]}`
   * returned exactly the 3 containing our pubkey, so the filter is applied
   * rather than ignored. Narrowing matters because the alternative is walking
   * the whole shared kind:39000 space, which is far larger and can exhaust
   * `queryAll`'s page cap.
   *
   * Buzz is self-hostable, so a relay on the other end may be older than the
   * one probed. Two guards cover that, in the two directions it can fail:
   * a relay that IGNORES the tag filters returns a superset, which the
   * client-side filtering below still reduces correctly; a relay that does not
   * SUPPORT them returns nothing, which would silently empty the list, so an
   * empty answer retries unfiltered rather than being believed.
   */
  async listDirectMessages(): Promise<Listing<DirectMessage>> {
    const me = getPublicKeyHex(this.secretKey);
    const narrowed = await this.queryAll({ kinds: [39000], "#p": [me], "#t": ["dm"] });
    // `complete` comes from whichever walk supplied the events.
    const { events, complete } = narrowed.events.length > 0 ? narrowed : await this.queryAll({ kinds: [39000] });

    const conversations = events
      .filter((event) => isDmChannel(event) && hasParticipant(event, me))
      .map((event) => ({
        channelId: tagValue(event, "d") ?? "",
        participants: otherParticipants(event, me),
      }))
      // Without a `d` tag there is no channel id, so messages would be sent
      // with an empty `h` tag, the same reason listChannels drops those.
      .filter((conversation) => conversation.channelId !== "");

    // Kind 39000 is parameterized-replaceable, so the relay already keeps at
    // most one event per (kind, d) coordinate; this dedupe is a defensive
    // backstop in case that guarantee is ever violated. Two events sharing a
    // `d` tag would otherwise become a duplicate React key downstream; keep
    // only the first one seen.
    const seenChannelIds = new Set<string>();
    const deduped = conversations.filter((conversation) => {
      if (seenChannelIds.has(conversation.channelId)) return false;
      seenChannelIds.add(conversation.channelId);
      return true;
    });

    const others = [...new Set(deduped.flatMap((c) => c.participants))];
    const [names, closed] = await Promise.all([
      this.lookupProfiles(others),
      deduped.length > 0 ? this.closedConversations(me) : new Set<string>(),
    ]);
    const open = deduped.filter((conversation) => !closed.has(conversation.channelId));

    return {
      items: open.map((conversation) => ({
        ...conversation,
        name: conversationName(conversation.participants, names),
      })),
      complete,
    };
  }

  /**
   * The conversations with the latest messages, newest first. `complete` is
   * false when there are, or may be, more. One nobody has written in is left out.
   *
   * One query reads the latest messages of all of them together instead of one
   * each. A busy conversation can fill that answer and push others out of it,
   * but those are then older than everything in it, so the order still holds.
   */
  async listRecentConversations(limit: number): Promise<Listing<RecentConversation>> {
    const me = getPublicKeyHex(this.secretKey);
    const { items: conversations, complete } = await this.listDirectMessages();
    const byId = new Map<string | undefined, DirectMessage>(conversations.map((dm) => [dm.channelId, dm]));

    const answers = await Promise.all(
      batched(conversations.map((dm) => dm.channelId)).map((ids) =>
        this.query([{ kinds: MESSAGE_KINDS, "#h": ids, limit: RELAY_MAX_RESULTS }]),
      ),
    );
    const latest = new Map<DirectMessage, NostrEvent>();
    for (const event of answers.flat().sort(newestFirst)) {
      const conversation = byId.get(tagValue(event, "h"));
      if (conversation && !latest.has(conversation)) latest.set(conversation, event);
    }

    const shown = [...latest].slice(0, limit);
    const events = shown.map(([, event]) => event);
    const [edited, names] = await Promise.all([this.withEdits(events), this.authorNames(events)]);
    return {
      items: shown.map(([conversation], i) => ({
        ...conversation,
        lastMessage: toMessage(edited[i], names),
        lastMessageIsMine: edited[i].pubkey === me,
      })),
      complete: complete && latest.size <= limit,
    };
  }

  /**
   * The channel ids of the conversations we have closed in Buzz. Closing one
   * does not end it: the relay keeps a single record per person with an `h` tag
   * for each closed conversation, drops the tag when it is opened again, and
   * leaves it to each client to hide them.
   *
   * When the record cannot be read nothing is hidden: a closed conversation
   * showing up again is better than losing every conversation.
   */
  private async closedConversations(me: string): Promise<Set<string>> {
    const records = await this.query([{ kinds: [KIND_DM_VISIBILITY], "#p": [me], limit: 1 }]).catch(() => []);
    if (records.length === 0) return new Set();
    const { tags } = records.reduce(newerEvent);
    return new Set(tags.filter((tag) => Array.isArray(tag) && tag[0] === "h").map((tag) => tag[1]));
  }

  /**
   * The channels and conversations with unread messages, newest first, by the
   * rules Buzz's own sidebar goes by (see `unread.ts`). It only reads: opening a
   * channel in Buzz is what marks it read.
   *
   * A failure anywhere is thrown rather than worked around, because every
   * partial answer here is a wrong number. Two gaps are reported instead:
   * `complete` is false when there were more messages than this reads, so a count
   * may be too low, and `readStateComplete` when one of our own stored records
   * was unreadable, so it may be off either way.
   */
  async listUnread(): Promise<UnreadListing> {
    const me = getPublicKeyHex(this.secretKey);
    const now = Math.floor(Date.now() / 1000);
    const [read, memberships] = await Promise.all([
      this.readState(me, now),
      this.queryAll({ kinds: [39002], "#p": [me] }),
      this.checkReadStateIsCurrent(),
    ]);
    const memberOf = [...new Set(memberships.events.map((event) => toChannel(event).id).filter((id) => id !== ""))];

    const [described, closed] = await Promise.all([
      Promise.all(batched(memberOf).map((ids) => this.queryAll({ kinds: [39000], "#d": ids }))),
      memberOf.length > 0 ? this.closedConversations(me) : new Set<string>(),
    ]);
    const channels = new Map(
      described
        .flatMap(({ events }) => events)
        .filter((event) => !isArchived(event))
        .map((event) => [toChannel(event).id, event] as const)
        .filter(([id]) => !closed.has(id)),
    );

    // Each batch starts from the channel read longest ago; `countUnread` then
    // holds every message against its own channel's position.
    const walks = await Promise.all(
      batched([...channels.keys()]).map((ids) =>
        this.queryAll(
          { kinds: UNREAD_KINDS, "#h": ids, since: Math.min(...ids.map((id) => readThrough(read, id, now))) + 1 },
          MAX_UNREAD_PAGES,
        ),
      ),
    );
    const messages = walks.flatMap(({ events }) => events);

    const dms = new Set([...channels].filter(([, event]) => isDmChannel(event)).map(([id]) => id));
    const context: UnreadContext = { me, read, dms, joined: new Set(), now };
    const threads = await this.joinedThreads(threadsToCheck(messages, context), me);
    context.joined = threads.joined;
    const counts = countUnread(messages, context);

    const unread = [...channels].filter(([id]) => counts.has(id) || isMarkedUnread(read, id));
    const people = new Set(unread.filter(([id]) => dms.has(id)).flatMap(([, event]) => otherParticipants(event, me)));
    const names = await this.lookupProfiles([...people]);

    const items = unread.map(([id, event]): UnreadChannel => {
      const isDm = dms.has(id);
      const name = isDm ? conversationName(otherParticipants(event, me), names) : toChannel(event).name || id;
      const { count, mentions, latestAt } = counts.get(id) ?? { count: 0, mentions: 0 };
      return { channel: { id, name }, isDm, count, mentions, marked: isMarkedUnread(read, id), latestAt };
    });
    return {
      items: items.sort((a, b) => (b.latestAt ?? 0) - (a.latestAt ?? 0)),
      complete: [memberships, ...described, ...walks, threads].every((walk) => walk.complete),
      readStateComplete: read.complete,
    };
  }

  /**
   * Throws when Buzz keeps what we have read in its newer API (`buzz_v1` in the
   * relay's NIP-11 description). The Buzz app then stops updating the records
   * `readState` reads while the relay goes on serving them, so every count would
   * look right and be wrong.
   *
   * A relay with no such description is an older one and has no such API. One
   * that fails to answer may well have it, so that failure is reported.
   */
  private async checkReadStateIsCurrent(): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${this.relayUrl}/`, { headers: { Accept: "application/nostr+json" } });
    } catch {
      throw new RelayError(`Cannot reach relay at ${this.relayUrl}`);
    }
    if (res.status >= 500) throw new RelayError(`Relay rejected the request (status ${res.status})`, res.status);
    const info = (await res.json().catch(() => null)) as { buzz_v1?: unknown } | null;
    if (info?.buzz_v1) {
      throw new RelayError(
        "Your workspace now stores what you have read in a new way that this extension cannot read yet, so any count would be wrong. Check your unread messages in Buzz.",
      );
    }
  }

  /**
   * What our devices have stored about what we have read. The relay answers this
   * exact filter with one consistent snapshot of those records instead of a list
   * of events. Reading them page by page could miss a record a device replaces
   * meanwhile, and so count read messages as unread. A relay without the
   * snapshot ignores the extra field and answers with ordinary events, which is
   * why the shape of the answer is checked.
   */
  private async readState(me: string, now: number): Promise<ReadState> {
    const snapshot = (await this.post("/query", [{ kinds: [30078], authors: [me], read_state_snapshot: 1 }])) as {
      read_state_snapshot?: unknown;
      complete?: unknown;
      events?: unknown;
    };
    if (snapshot.read_state_snapshot !== 1 || snapshot.complete !== true || !Array.isArray(snapshot.events)) {
      throw new RelayError(
        "This relay cannot say what you have already read, so there is nothing to count from. It may need a newer version of Buzz.",
      );
    }
    return parseReadState(snapshot.events, (content) => decryptFromSelf(content, this.secretKey), now);
  }

  /**
   * Which of these messages we wrote or answered, with the threads our answers
   * are in. Buzz counts a reply as unread only in a thread we are part of, and
   * our part in it can be far older than the messages being counted.
   *
   * `complete` is false when an answer came back full: it may have left out an
   * older reply of ours, and with it every unread reply in that thread.
   */
  private async joinedThreads(ids: string[], me: string): Promise<{ joined: Set<string>; complete: boolean }> {
    const mine = await Promise.all(
      batched(ids).map((batch) =>
        this.query([
          { kinds: UNREAD_KINDS, authors: [me], ids: batch, limit: RELAY_MAX_RESULTS },
          { kinds: UNREAD_KINDS, authors: [me], "#e": batch, limit: RELAY_MAX_RESULTS },
        ]),
      ),
    );
    const joined = new Set(
      mine.flat().flatMap((event) => {
        const { rootId, parentId } = getThreadReference(event.tags);
        return [event.id, rootId, parentId].filter((id) => id !== null);
      }),
    );
    return { joined, complete: mine.every((events) => events.length < RELAY_MAX_RESULTS) };
  }

  /**
   * Open a conversation with someone and return its channel id. The publish is
   * idempotent: when a conversation already exists the relay answers with that
   * conversation's id instead of creating a second one.
   *
   * The id is generated here and sent as the `d` tag, then the relay's own id is
   * preferred if it returns one. That fallback is what Buzz's CLI does, and it
   * is load-bearing: without it, a relay that does not echo an id leaves us with
   * no channel to send into.
   */
  async openDirectMessage(pubkey: string): Promise<string> {
    const localId = randomUUID();
    const result = await this.publishSigned({
      kind: 41010,
      tags: [
        ["p", pubkey],
        ["d", localId],
      ],
      content: "",
    });
    return parseOpenedChannelId(result.message) ?? localId;
  }

  private async publishSigned(fields: {
    kind: number;
    tags: string[][];
    content: string;
  }): Promise<{ accepted: boolean; message: string }> {
    const stored = isReplaceableKind(fields.kind)
      ? await this.storedReplaceableCreatedAt(fields.kind, fields.tags)
      : undefined;
    const created_at = nextCreatedAt(fields.kind, fields.tags, stored);
    const event = signEvent({ ...fields, created_at }, this.secretKey);
    const result = await this.publish(event);
    if (!result.accepted) {
      // Carry the relay's own reason when it gives one: a bare "auth or
      // permission" is what hid the kind:20001 WebSocket-only rejection.
      throw new RelayError(
        result.message
          ? `Relay rejected the request: ${result.message.slice(0, 200)}`
          : "Relay rejected the request (auth or permission)",
      );
    }
    return result;
  }

  /**
   * The `created_at` of the event the relay currently stores for a replaceable
   * coordinate of ours, or undefined when there is none. Seeding the clock from
   * the relay is what makes the monotonicity survive a process boundary: the
   * in-process map above is gone the moment the Raycast command exits, and a
   * new process that stamped only `now` could land below an event this same
   * client pushed into the future seconds earlier, which the relay would keep
   * while still answering "accepted".
   *
   * One extra query per replaceable publish; status changes are not a hot path.
   * A replaceable kind carrying no `d` tag (the 10000-19999 range, which this
   * client never publishes) simply finds nothing here and falls back to the
   * in-process floor.
   */
  private async storedReplaceableCreatedAt(kind: number, tags: string[][]): Promise<number | undefined> {
    let events: NostrEvent[];
    try {
      events = await this.query([
        { kinds: [kind], authors: [getPublicKeyHex(this.secretKey)], "#d": [replaceableDTag(tags)], limit: 1 },
      ]);
    } catch {
      // A failed pre-read must not block the publish: the in-process floor
      // still applies, and the publish itself reports any real relay trouble.
      return undefined;
    }
    const timestamps = events.map((event) => event.created_at).filter((at) => Number.isFinite(at));
    return timestamps.length === 0 ? undefined : Math.max(...timestamps);
  }

  private async post(path: string, body: unknown): Promise<unknown> {
    const url = `${this.relayUrl}${path}`;
    const bodyStr = JSON.stringify(body);
    const authorization = buildNip98Header(url, "POST", bodyStr, this.secretKey);

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authorization },
        body: bodyStr,
      });
    } catch {
      // Do not include the caught error: it must never risk echoing request data.
      throw new RelayError(`Cannot reach relay at ${this.relayUrl}`);
    }

    if (!res.ok) {
      const detail = await readRelayError(res);
      throw new RelayError(
        detail
          ? `Relay rejected the request (status ${res.status}): ${detail}`
          : `Relay rejected the request (status ${res.status})`,
        res.status,
      );
    }
    return res.json();
  }
}
