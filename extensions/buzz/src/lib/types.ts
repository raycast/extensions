export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

export interface EventTemplate {
  kind: number;
  created_at: number;
  tags: string[][];
  content: string;
}

export type Filter = {
  ids?: string[];
  authors?: string[];
  kinds?: number[];
  since?: number;
  until?: number;
  limit?: number;
  search?: string;
  /**
   * Buzz's keyset cursor extension, sent only together with `until`: the relay
   * resumes after `(until, before_id)` in `(created_at DESC, id ASC)` order.
   */
  before_id?: string;
  /**
   * Buzz's channel window extension: only messages that start a conversation,
   * for exactly one `#h`. The other two add each thread's totals and what has
   * happened to the messages since (edits, reactions, deletions). An older relay
   * ignores all three and answers as if they were not there.
   */
  top_level?: boolean;
  include_summaries?: boolean;
  include_aux?: boolean;
} & { [tag: `#${string}`]: string[] | undefined };

export interface Channel {
  id: string;
  name: string;
  about?: string;
}

/** The place in a relay's answer the next page starts after. */
export interface PageCursor {
  until: number;
  before_id: string;
}

export interface Message {
  id: string;
  author: string;
  /** The author's profile name, or their shortened pubkey when there is none. */
  authorName: string;
  content: string;
  createdAt: number;
  channelId: string;
  /**
   * Count of thread replies collapsed into this message. Only meaningful for
   * messages returned by `BuzzClient.getMessages`, which does the collapsing;
   * `searchMessages` results always report 0 here, whether or not the message
   * actually has replies, because search does not do thread collapsing.
   */
  replyCount: number;
}

/** A message that tags us, with where it was posted. */
export interface Mention extends Message {
  /** "#finance", "Direct message" or "DM with Ana, Bo". Empty when it is in no channel. */
  place: string;
}

export interface UserStatus {
  text: string;
  emoji: string;
  /** When it ends, in unix seconds. Absent when it lasts until it is changed. */
  expiresAt?: number;
}

/** Someone (or some agent) who can be sent a direct message. */
export interface Person {
  pubkey: string;
  /** Display name from their kind:0 profile, or a shortened pubkey. */
  name: string;
}

/** An open DM conversation, which on Buzz is an ordinary private channel. */
export interface DirectMessage {
  channelId: string;
  /** Participants other than us. Empty when the conversation is with ourselves. */
  participants: string[];
  /** Resolved participant names, joined, for the list row. */
  name: string;
}

/** A conversation with the last thing said in it. */
export interface RecentConversation extends DirectMessage {
  lastMessage: Message;
  lastMessageIsMine: boolean;
}

/**
 * A list read by walking the relay, with whether the walk reached the end.
 * `complete: false` means the walk stopped early (its page cap, or a relay that
 * could not advance), so the items are a prefix, not the whole list.
 */
export interface Listing<T> {
  items: T[];
  complete: boolean;
}

export interface MessagePage {
  messages: Message[];
  /** How many events the messages were drawn from; see `BuzzClient.getMessages`. */
  fetchedCount: number;
  /** Where older messages start. Absent when there are none, or the relay cannot page. */
  older?: PageCursor;
}

/** A channel or conversation with something unread in it. */
export interface UnreadChannel {
  channel: Channel;
  isDm: boolean;
  /** Unread messages. 0 when the channel is listed only because it is `marked`. */
  count: number;
  /** How many of them mention us. Always 0 for a conversation. */
  mentions: number;
  /** Marked unread by hand in Buzz, whatever has been read in it. */
  marked: boolean;
  /** When the newest unread message was posted. Absent when `count` is 0. */
  latestAt?: number;
}

export interface UnreadListing extends Listing<UnreadChannel> {
  /** False when some of our own read state could not be read, so counts may be too high or too low. */
  readStateComplete: boolean;
}
