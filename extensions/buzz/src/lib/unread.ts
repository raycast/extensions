import { RETENTION_SECONDS, type ReadState } from "./read-state";
import { getThreadReference, isBroadcastReply } from "./threading";
import type { NostrEvent } from "./types";

/**
 * Which messages are unread, by the rules Buzz 1.x goes by for its sidebar
 * (`src/features/relay/unread.ts` in block/buzz-app), so the counts here and
 * the rows there agree. Pure: `BuzzClient.listUnread` does the reading.
 *
 * Known difference: Buzz keeps a few marks on the device that made them, such
 * as "seen" for a single mention. Those cannot be read from anywhere else, so a
 * mention looked at but not read through can still count here.
 */
export interface UnreadContext {
  me: string;
  read: ReadState;
  /** The channels that are direct-message conversations. */
  dms: Set<string>;
  /** Messages I wrote, and those my replies answer: the threads I am part of. */
  joined: Set<string>;
  now: number;
}

export interface UnreadCount {
  count: number;
  /** How many of them mention me. Always 0 for a direct message. */
  mentions: number;
  latestAt: number;
}

/** How far a whole channel was read. Nothing at or before this can be unread. */
export function readThrough(read: ReadState, channelId: string, now: number): number {
  return Math.max(now - RETENTION_SECONDS, read.frontiers.get(channelId) ?? 0);
}

function hasTag(event: NostrEvent, name: string, value: string): boolean {
  return event.tags.some((tag) => tag[0] === name && tag[1] === value);
}

/**
 * Whether a message names me. A workflow also names its owner, to credit them,
 * on everything it posts; only `buzz:workflow-mention` makes that a mention.
 */
export function mentionsMe(event: NostrEvent, me: string): boolean {
  if (!hasTag(event, "p", me)) return false;
  return !hasTag(event, "buzz:workflow-owner", me) || hasTag(event, "buzz:workflow-mention", me);
}

/** Whether this is agents talking to each other, which Buzz keeps quiet even when it tags us. */
export function isBetweenAgents(event: NostrEvent): boolean {
  return hasTag(event, "audience", "agents");
}

/** What the rules need to know of a message, or undefined when it never counts. */
function describeMessage(event: NostrEvent, context: UnreadContext) {
  const channelId = event.tags.find((tag) => tag[0] === "h")?.[1];
  if (channelId === undefined || event.pubkey === context.me || isBetweenAgents(event)) return undefined;

  const { frontiers, follows } = context.read;
  const { rootId, parentId } = getThreadReference(event.tags);
  const isDm = context.dms.has(channelId);
  const mentioned = !isDm && mentionsMe(event, context.me);
  const position = (key: string) => frontiers.get(key) ?? 0;
  const readAt = Math.max(
    readThrough(context.read, channelId, context.now),
    position(`msg:${event.id}`),
    position(`thread:${rootId}`),
    position(`thread-activity:${rootId}`),
  );
  return {
    channelId,
    rootId,
    parentId,
    isDm,
    mentioned,
    position,
    readAt,
    choice: follows.get(`${channelId}:${rootId}`),
  };
}

/**
 * The messages to look up before counting, to learn which threads I am part of:
 * the root and the parent of every reply that nothing else decides.
 */
export function threadsToCheck(events: NostrEvent[], context: UnreadContext): string[] {
  const ids = new Set<string>();
  for (const event of events) {
    const message = describeMessage(event, context);
    if (!message || message.isDm || message.mentioned || message.choice !== undefined) continue;
    if (message.rootId === null || message.parentId === null) continue;
    if (event.created_at <= message.readAt) continue;
    ids.add(message.rootId).add(message.parentId);
  }
  return [...ids];
}

/** Unread messages per channel. A channel with none is absent. */
export function countUnread(events: NostrEvent[], context: UnreadContext): Map<string, UnreadCount> {
  const counts = new Map<string, UnreadCount>();
  for (const event of new Map(events.map((e) => [e.id, e])).values()) {
    const message = describeMessage(event, context);
    if (!message) continue;
    const { channelId, rootId, parentId, isDm, mentioned, position } = message;

    const isReply = parentId !== null;
    const inMyThread =
      isReply && (message.choice ?? (context.joined.has(parentId) || context.joined.has(rootId as string)));
    // What Buzz singles out for me. The rest of a channel is ordinary: it can be
    // muted, and catching up on the channel reads it.
    const forMe = isDm || mentioned || inMyThread;
    if (!forMe) {
      if (isReply && !isBroadcastReply(event.tags)) continue;
      if (context.read.muted.has(channelId)) continue;
    }
    const caughtUp = forMe || isReply ? 0 : Math.max(position(`activity:${channelId}`), position(`seen:${channelId}`));
    if (event.created_at <= Math.max(message.readAt, caughtUp)) continue;

    const known = counts.get(channelId) ?? { count: 0, mentions: 0, latestAt: 0 };
    counts.set(channelId, {
      count: known.count + 1,
      mentions: known.mentions + (mentioned ? 1 : 0),
      latestAt: Math.max(known.latestAt, event.created_at),
    });
  }
  return counts;
}
