import { usePromise } from "@raycast/utils";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import type { ConnectionPreview, Session } from "./auth";
import { useAvatarImages } from "./avatars";
import { isAccountEmail, isAccountPerson, spaceName } from "./presentation";
import { ReadCache } from "./read-cache";
import { DirectContact, readSavedConversations, SavedConversations } from "./saved-conversations";
import { findOtherMember } from "./space-members";
import { usePages } from "./use-pages";
import type { Membership, Person, Space } from "./webex";

const noPeople: DirectContact[] = [];
type RoomMembers = ReadonlyMap<string, Membership | null>;
type MemberResults = { session: Session; ids: string[]; members: RoomMembers };

const noMembers: RoomMembers = new Map();
const membershipRequests = 3;
const membershipLifetime = 2 * 60_000;

function spaceMatchesAccount(space: Space, account: Person): boolean {
  if (space.errors?.title) return false;
  const name = space.title?.trim().toLowerCase();
  const title = name?.endsWith("(you)") && /\s/.test(name.at(-6) ?? "") ? name.slice(0, -5).trimEnd() : name;
  return !!title && (title === account.displayName?.trim().toLowerCase() || isAccountEmail(account, title));
}

function createMemberResults() {
  let current: MemberResults | undefined;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish(results: MemberResults) {
      current = results;
      for (const listener of listeners) listener();
    },
  };
}

function useOtherMembers(session: Session | undefined, roomIds: string[]) {
  const [cache] = useState(() => new ReadCache<Membership | null>(150));
  const [results] = useState(createMemberResults);
  const latest = useSyncExternalStore(results.subscribe, results.getSnapshot);
  const abortable = useRef<AbortController>(null);
  const previousLoad = useRef<Promise<void>>(null);
  const loadRoomMembers = useCallback(
    async (ids: string[], signal: AbortSignal) => {
      if (!session) return;
      const { person, webex } = session;
      const members = new Map<string, Membership | null>();
      const pending: string[] = [];
      for (const id of ids) {
        const member = cache.get(JSON.stringify([person.id, id]));
        if (member === undefined) pending.push(id);
        else members.set(id, member);
      }

      // Publish each result while usePromise tracks the lifetime of the whole lookup.
      const publish = () => results.publish({ session, ids, members: new Map(members) });
      publish();
      const queue = pending.values();
      const loadMembers = async () => {
        for (const id of queue) {
          if (signal.aborted) return;
          const member = await findOtherMember(webex, id, person, signal).catch(() => undefined);
          if (signal.aborted) return;
          if (member === undefined) continue;
          cache.set(JSON.stringify([person.id, id]), member, membershipLifetime);
          members.set(id, member);
          publish();
        }
      };
      await Promise.all(Array.from({ length: Math.min(membershipRequests, pending.length) }, loadMembers));
    },
    [cache, results, session],
  );
  const { isLoading } = usePromise(
    (load: typeof loadRoomMembers, ids: string[]) => {
      const signal = abortable.current!.signal;
      // Wait for the cancelled workers to exit before starting any replacement requests.
      const nextLoad = Promise.resolve(previousLoad.current).then(() => {
        signal.throwIfAborted();
        return load(ids, signal);
      });
      previousLoad.current = nextLoad.catch(() => undefined);
      return nextLoad;
    },
    [loadRoomMembers, roomIds],
    { abortable, execute: !!session && roomIds.length > 0 },
  );

  if (!session || roomIds.length === 0) return { members: noMembers, isLoading: false };
  if (
    latest?.session === session &&
    latest.ids.length === roomIds.length &&
    roomIds.every((id, i) => id === latest.ids[i])
  ) {
    return { members: latest.members, isLoading };
  }

  const cached = new Map<string, Membership | null>();
  for (const id of roomIds) {
    const member = cache.peek(JSON.stringify([session.person.id, id]));
    if (member !== undefined) cached.set(id, member);
  }
  return { members: cached, isLoading: true };
}

function useSavedConversations(accountId?: string) {
  const abortable = useRef<AbortController>(null);
  const { data } = usePromise(
    async (id?: string) => {
      if (!id) return;
      const conversations = await readSavedConversations(id, abortable.current!.signal);
      return { accountId: id, conversations };
    },
    [accountId],
    { abortable, execute: !!accountId },
  );
  return data && data.accountId === accountId ? data.conversations : undefined;
}

function findSpaces(displayed: Space[], known: Space[] | undefined, query: string) {
  const candidates =
    query && known?.length
      ? [...new Map([...known, ...displayed].map((space) => [space.id, space])).values()]
      : displayed;
  return candidates
    .filter((space) => spaceName(space).toLocaleLowerCase().includes(query))
    .sort((a, b) => (b.lastActivity ?? b.created ?? "").localeCompare(a.lastActivity ?? a.created ?? ""));
}

function useSpaceMembers(
  spaces: Space[],
  session: Session | undefined,
  account: Person | undefined,
  saved?: SavedConversations,
) {
  const savedPeople = saved?.people ?? noPeople;
  const savedById = new Map(savedPeople.map((person) => [person.id, person]));
  const peopleByRoom = new Map<string, Person>();

  for (const { id, type } of spaces) {
    if (type !== "direct") continue;
    const person = saved?.directRooms.get(id)?.person;
    if (person && !isAccountPerson(account, person)) peopleByRoom.set(id, savedById.get(person.id) ?? person);
  }

  const { members, isLoading } = useOtherMembers(
    session,
    spaces.filter(({ id, type }) => type === "direct" && !peopleByRoom.has(id)).map(({ id }) => id),
  );
  for (const { id, type } of spaces) {
    if (type !== "direct" || peopleByRoom.has(id)) continue;
    const member = members.get(id);
    if (member?.personId) peopleByRoom.set(id, savedById.get(member.personId) ?? { id: member.personId });
  }

  const directPeople = [...new Map([...peopleByRoom.values()].map((person) => [person.id, person])).values()];
  const avatars = useAvatarImages(directPeople, session, savedPeople, { lookupProfiles: true });
  const spaceAvatars = useAvatarImages(spaces, undefined, noPeople, { lookupProfiles: false });
  let checkingMembership = false;
  const visibleSpaces = spaces.filter((space) => {
    if (!account || space.type !== "direct" || !spaceMatchesAccount(space, account)) return true;
    const member = members.get(space.id);
    if (peopleByRoom.has(space.id) || member) return true;
    if (member === undefined && isLoading) checkingMembership = true;
    return false;
  });
  return { peopleByRoom, avatars, spaceAvatars, visibleSpaces, checkingMembership };
}

export function useBrowseSpaces(session?: Session, preview?: ConnectionPreview) {
  const [search, setSearch] = useState("");
  const webex = session?.webex;
  const account = session?.person ?? preview?.account;
  const load = useCallback(
    async (next: string | undefined, signal: AbortSignal, refresh: boolean) =>
      webex?.listSpaces(next, signal, refresh) ?? { items: [] },
    [webex],
  );
  const page = usePages(load, { enabled: !!webex });
  const saved = useSavedConversations(session?.person.id) ?? preview?.conversations;
  const displayed = page.hasLoaded ? page.items : (preview?.spaces?.items ?? page.items);
  const query = search.trim().toLocaleLowerCase();
  const accountKnown = session || account?.displayName || account?.emails?.length;
  const candidates = accountKnown ? findSpaces(displayed, saved?.spaces, query) : [];
  const {
    visibleSpaces: spaces,
    peopleByRoom,
    avatars,
    spaceAvatars,
    checkingMembership,
  } = useSpaceMembers(candidates, session, account, saved);
  const connecting = !session && preview?.spaces !== undefined;
  const isLoading = spaces.length === 0 && (connecting || page.isLoading || checkingMembership);

  return {
    search,
    setSearch,
    spaces,
    peopleByRoom,
    avatars,
    spaceAvatars,
    isLoading,
    connecting,
    hasSearched: !!query,
    showEmptyResult: page.hasLoaded && !page.isLoading && !checkingMembership,
    error: page.error,
    reload: page.reload,
    loadMore: page.loadMore,
  };
}
