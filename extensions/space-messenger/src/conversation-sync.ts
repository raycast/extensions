import { setTimeout } from "node:timers/promises";
import {
  DirectContact,
  finishConversationSync,
  finishRecentConversationSync,
  messageTime,
  SavedConversations,
  saveDirectRoomCheck,
} from "./saved-conversations";
import { findOtherMember } from "./space-members";
import { Message, Person, Space, WebexClient, WebexResponseError } from "./webex";

const syncInterval = 10 * 60_000;
// Shorter than the 5m schedule in package.json so a run that Raycast starts slightly early still syncs.
const recentSyncInterval = 4 * 60_000;
const requestInterval = 300;
const maxMessagePages = 3;
const recentMessagePages = 1;
const maxRecentDirectSpaces = 6;

function isAuthor(message: Message, person: Person): boolean {
  if (message.personId) return message.personId === person.id;
  return (
    !!message.personEmail &&
    !!person.emails?.some((email) => email.toLowerCase() === message.personEmail?.toLowerCase())
  );
}

function otherMessageAuthor(messages: Message[], account: Person, displayName?: string): Person | undefined {
  const other = messages.find((message) => message.personId && !isAuthor(message, account));
  if (!other?.personId) return;
  return { id: other.personId, displayName, emails: other.personEmail ? [other.personEmail] : undefined };
}

async function readOtherMember(webex: WebexClient, space: Space, account: Person, signal: AbortSignal) {
  await setTimeout(requestInterval, undefined, { signal });
  try {
    const other = await findOtherMember(webex, space.id, account, signal);
    if (!other?.personId) return;
    return {
      id: other.personId,
      displayName: other.personDisplayName || (space.errors?.title ? undefined : space.title),
      emails: other.personEmail ? [other.personEmail] : undefined,
    };
  } catch (error) {
    if (!roomIsUnavailable(error)) throw error;
  }
}

async function checkDirectSpace(
  webex: WebexClient,
  space: Space,
  account: Person,
  signal: AbortSignal,
  maxPages: number,
) {
  const displayName = space.errors?.title ? undefined : space.title;
  let sent = false;
  let lastMessageAt: number | undefined;
  let otherPerson: Person | undefined;
  let triedMemberships = false;
  let next: string | undefined;
  const pages = new Set<string>();

  for (let pageCount = 0; pageCount < maxPages; pageCount++) {
    await setTimeout(requestInterval, undefined, { signal });
    const page = await webex.listMessages(space.id, next, signal);
    lastMessageAt ??= messageTime(page.items[0]?.created);
    sent ||= page.items.some((message) => isAuthor(message, account));
    otherPerson ??= otherMessageAuthor(page.items, account, displayName);
    if (sent && !otherPerson && !triedMemberships) {
      triedMemberships = true;
      otherPerson = await readOtherMember(webex, space, account, signal);
    }
    if (sent && otherPerson) return { sent, person: otherPerson, lastMessageAt, readAllPages: !page.next };
    next = page.next;
    if (!next) break;
    if (pages.has(next)) throw new Error("Webex returned a repeated message page.");
    pages.add(next);
  }

  return { sent, person: undefined, lastMessageAt, readAllPages: !next };
}

function roomIsUnavailable(error: unknown): boolean {
  return error instanceof WebexResponseError && (error.status === 403 || error.status === 404);
}

async function syncSpace(
  webex: WebexClient,
  space: Space,
  account: Person,
  saved: SavedConversations,
  signal: AbortSignal,
  maxPages = maxMessagePages,
) {
  if (space.type !== "direct") return;
  const previous = saved.directRooms.get(space.id);
  if (space.lastActivity && previous?.lastActivity === space.lastActivity) return;
  if (previous?.person && !space.lastActivity) return;

  try {
    if (previous?.person) {
      await setTimeout(requestInterval, undefined, { signal });
      const latest = await webex.getLatestMessage(space.id, signal);
      signal.throwIfAborted();
      const lastMessageAt = messageTime(latest?.created) ?? previous.lastMessageAt;
      await saveDirectRoomCheck(account.id, space.id, {
        lastActivity: space.lastActivity,
        lastMessageAt,
        person: previous.person,
      });
      return { ...previous.person, lastMessageAt };
    }

    const { sent, person, lastMessageAt, readAllPages } = await checkDirectSpace(
      webex,
      space,
      account,
      signal,
      maxPages,
    );
    signal.throwIfAborted();
    // Saved rooms are skipped until their lastActivity changes, so a shallower check
    // must not record a partly read room as never messaged.
    const neverMessaged = !sent && (readAllPages || maxPages >= maxMessagePages);
    if (person || neverMessaged) {
      await saveDirectRoomCheck(account.id, space.id, { lastActivity: space.lastActivity, lastMessageAt, person });
    }
    if (person) return { ...person, lastMessageAt };
  } catch (error) {
    if (!roomIsUnavailable(error)) throw error;
  }
}

export async function syncRecentConversations(
  webex: WebexClient,
  account: Person,
  saved: SavedConversations,
  signal: AbortSignal,
  { force = false } = {},
) {
  if (!force && Date.now() - saved.lastRecentSync < recentSyncInterval) return;
  const startedAt = Date.now();

  // Rooms are sorted by last activity; inspect only this page and this small direct-chat batch.
  const page = await webex.listSpaces(undefined, signal, true);
  const recentDirectSpaces = page.items.filter(({ type }) => type === "direct").slice(0, maxRecentDirectSpaces);
  for (const space of recentDirectSpaces) {
    signal.throwIfAborted();
    await syncSpace(webex, space, account, saved, signal, recentMessagePages);
  }

  signal.throwIfAborted();
  await finishRecentConversationSync(account.id, startedAt);
}

export async function syncConversations(
  webex: WebexClient,
  account: Person,
  saved: SavedConversations,
  signal: AbortSignal,
  onContact: (person: DirectContact) => void,
) {
  if (Date.now() - saved.lastSync < syncInterval) return;

  const seen = new Set<string>();
  const pages = new Set<string>();
  let next: string | undefined;
  for (;;) {
    await setTimeout(requestInterval, undefined, { signal });
    const page = await webex.listSpaces(next, signal);
    for (const space of page.items) {
      signal.throwIfAborted();
      if (seen.has(space.id)) continue;
      seen.add(space.id);
      const person = await syncSpace(webex, space, account, saved, signal);
      if (person && !signal.aborted) onContact(person);
    }
    next = page.next;
    if (!next) break;
    if (pages.has(next)) throw new Error("Webex returned a repeated space page.");
    pages.add(next);
  }

  signal.throwIfAborted();
  await finishConversationSync(
    account.id,
    saved.spaces.filter(({ id }) => !seen.has(id)),
  );
}
