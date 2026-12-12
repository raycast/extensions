import type { NostrEvent } from "./types";

/**
 * Reading what somebody has read in Buzz (NIP-RS in block/buzz), as their own
 * devices stored it. Nothing here writes: Buzz owns this state, and a wrong
 * write would mark things read on every device.
 *
 * Every record is kind 30078, encrypted by the person to themselves, and told
 * apart by its `d` tag:
 *
 * - `read-state:<slot>`: how far each channel, thread or message was read, in
 *   unix seconds. Each device keeps its own slots; the furthest position wins.
 * - `read-state-unread-v2:<slot>`: channels marked unread by hand.
 * - `thread-follows:<slot>`: threads followed or unfollowed by hand.
 * - `channel-mutes`: one record, the muted channels.
 */

/** Buzz 1.x counts anything older than this as read, and forgets its position. */
export const RETENTION_SECONDS = 30 * 24 * 60 * 60;

/**
 * A channel marked unread: when it was last marked, when that was last undone,
 * and how far the channel had been read when it was marked.
 */
export interface UnreadMark {
  set: number;
  clear: number;
  baseline: number;
}

export interface ReadState {
  /**
   * How far each context was read, in unix seconds. A context is a channel id,
   * `thread:<root>`, `msg:<id>`, or one of Buzz 1.x's own: `activity:<channel>`,
   * `thread-activity:<root>` and `seen:<channel>` (see `unread.ts`).
   */
  frontiers: Map<string, number>;
  /** By channel id. */
  marks: Map<string, UnreadMark>;
  /** By `<channel>:<root>`: true follows, false unfollows, absent is automatic. */
  follows: Map<string, boolean>;
  muted: Set<string>;
  /**
   * False when a record could not be read. Without a read position a count comes
   * out too high, and without a followed thread too low, so it bounds nothing.
   */
  complete: boolean;
}

const RECORDS = ["read-state", "read-state-unread-v2", "thread-follows", "channel-mutes"];
const MAX_UINT32 = 0xffff_ffff;

function isPosition(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_UINT32;
}

/**
 * The entries of an object, or an error for anything else (null included, which
 * `Object.entries` refuses itself). The errors thrown while reading a record
 * never leave `parseReadState`, so their wording is for whoever reads this.
 */
function entriesOf(value: unknown): [string, unknown][] {
  if (typeof value !== "object" || Array.isArray(value)) throw new Error("Not an object");
  return Object.entries(value as object);
}

function expectVersion(actual: unknown, expected: number): void {
  if (actual !== expected) throw new Error("Unsupported version");
}

function readPositions(contexts: unknown, state: ReadState): void {
  for (const [key, value] of entriesOf(contexts)) {
    if (key.startsWith("ov_") || !isPosition(value)) continue;
    state.frontiers.set(key, Math.max(value, state.frontiers.get(key) ?? 0));
  }
}

/**
 * Marks are stored as up to three sibling keys per channel, `ov_s:`, `ov_c:`
 * and `ov_b:`, beside that channel's own read position.
 */
function readMarks(contexts: unknown, state: ReadState, now: number): void {
  readPositions(contexts, state);
  const values = new Map(entriesOf(contexts).filter((entry): entry is [string, number] => isPosition(entry[1])));
  const channels = new Set([...values.keys()].filter((key) => key.startsWith("ov_")).map((key) => key.slice(5)));
  for (const channel of channels) {
    const part = (prefix: string) => values.get(`${prefix}:${channel}`) ?? 0;
    const mark = { set: part("ov_s"), clear: part("ov_c"), baseline: part("ov_b") };
    if (Math.max(mark.set, mark.clear) < now - RETENTION_SECONDS) continue;
    const known = state.marks.get(channel) ?? { set: 0, clear: 0, baseline: 0 };
    state.marks.set(channel, {
      set: Math.max(known.set, mark.set),
      clear: Math.max(known.clear, mark.clear),
      baseline: Math.max(known.baseline, mark.baseline),
    });
  }
}

/** The later choice wins between devices, and unfollow wins a tie. */
function readFollows(threads: unknown, state: ReadState, chosenAt: Map<string, number>): void {
  for (const [thread, value] of entriesOf(threads)) {
    const choice = value as { follow?: unknown; at?: unknown };
    if (typeof choice.follow !== "boolean" || !isPosition(choice.at)) throw new Error("Unreadable thread choice");
    const known = chosenAt.get(thread) ?? -1;
    if (choice.at < known || (choice.at === known && choice.follow)) continue;
    chosenAt.set(thread, choice.at);
    state.follows.set(thread, choice.follow);
  }
}

function readMutes(channels: unknown, state: ReadState): void {
  for (const [channel, value] of entriesOf(channels)) {
    if ((value as { muted?: unknown }).muted === true) state.muted.add(channel);
  }
}

/**
 * Everything the account's own records say about what has been read. A record
 * that cannot be read is left out and reported through `complete`: one broken
 * record from one device should not take the whole answer with it, but it must
 * not pass for a full answer either.
 */
export function parseReadState(events: NostrEvent[], decrypt: (content: string) => string, now: number): ReadState {
  const state: ReadState = {
    frontiers: new Map(),
    marks: new Map(),
    follows: new Map(),
    muted: new Set(),
    complete: true,
  };
  const chosenAt = new Map<string, number>();

  for (const event of events) {
    const name = event.tags.find((tag) => tag[0] === "d")?.[1]?.split(":")[0];
    if (name === undefined || !RECORDS.includes(name)) continue;
    try {
      const record = Object.fromEntries(entriesOf(JSON.parse(decrypt(event.content))));
      if (name === "read-state") {
        expectVersion(record.v, 1);
        readPositions(record.contexts, state);
      } else if (name === "read-state-unread-v2") {
        expectVersion(record.v, 2);
        readMarks(record.contexts, state, now);
      } else if (name === "thread-follows") {
        expectVersion(record.v, 1);
        readFollows(record.threads, state, chosenAt);
      } else {
        expectVersion(record.version, 1);
        readMutes(record.channels, state);
      }
    } catch {
      state.complete = false;
    }
  }
  return state;
}

/**
 * Whether a channel stands marked unread: marked more recently than cleared,
 * and not read any further since.
 */
export function isMarkedUnread(state: ReadState, channelId: string): boolean {
  const mark = state.marks.get(channelId);
  if (!mark) return false;
  return mark.set > mark.clear && (state.frontiers.get(channelId) ?? 0) <= mark.baseline;
}
