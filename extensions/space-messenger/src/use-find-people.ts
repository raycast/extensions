import { useCallback, useEffect, useMemo, useState } from "react";
import type { ConnectionPreview, Session } from "./auth";
import { isAvatarUrl, useAvatarImages } from "./avatars";
import { syncConversations } from "./conversation-sync";
import { isAccountEmail, isAccountPerson, personName } from "./presentation";
import { DirectContact, readSavedConversations } from "./saved-conversations";
import { usePages } from "./use-pages";
import type { Person } from "./webex";

const noPeople: DirectContact[] = [];
const maxSuggestions = 25;

function isCompleteEmail(query: string): boolean {
  const parts = query.split("@");
  if (parts.length !== 2 || /\s/.test(query)) return false;
  const [user, domain] = parts;
  if (!user || !domain) return false;
  const dot = domain.indexOf(".", 1);
  return dot !== -1 && dot < domain.length - 1;
}

function mergePeople(account: Person | undefined, remembered: Person[], directory: Person[], query: string) {
  if (query.length < 2) return noPeople;
  const term = query.toLocaleLowerCase();
  const matches = new Map<string, Person>();
  for (const person of remembered) {
    if (isAccountPerson(account, person)) continue;
    if (
      personName(person).toLocaleLowerCase().includes(term) ||
      person.emails?.some((email) => email.toLocaleLowerCase().includes(term))
    ) {
      matches.set(person.id, person);
    }
  }
  for (const person of directory) {
    if (isAccountPerson(account, person)) continue;
    const saved = matches.get(person.id);
    const avatar = isAvatarUrl(person.avatar) ? person.avatar : saved?.avatar;
    matches.set(person.id, { ...saved, ...person, avatar });
  }
  return [...matches.values()];
}

function useDirectContacts(session?: Session) {
  const [saved, setSaved] = useState<{ accountId: string; people: DirectContact[] }>();
  const account = session?.person;
  const rememberPerson = useCallback(
    (person: DirectContact) => {
      if (!account || isAccountPerson(account, person)) return;
      setSaved((previous) => {
        const people = previous?.accountId === account.id ? previous.people : noPeople;
        const contact = people.find(({ id }) => id === person.id);
        const latest = {
          ...contact,
          ...person,
          avatar: person.avatar ?? contact?.avatar,
          lastMessageAt: Math.max(contact?.lastMessageAt ?? 0, person.lastMessageAt ?? 0),
        };
        return { accountId: account.id, people: [latest, ...people.filter(({ id }) => id !== person.id)] };
      });
    },
    [account],
  );

  useEffect(() => {
    if (!session) return;
    const { person, webex } = session;
    const controller = new AbortController();
    const { signal } = controller;
    void readSavedConversations(person.id)
      .then(async (saved) => {
        if (signal.aborted) return;
        setSaved({ accountId: person.id, people: saved.people });
        await syncConversations(webex.createBackgroundClient(), person, saved, signal, rememberPerson);
      })
      .catch(() => {
        // Directory search is still available when history cannot be loaded.
      });
    return () => controller.abort();
  }, [rememberPerson, session]);

  return { savedPeople: saved?.accountId === account?.id ? saved?.people : undefined, rememberPerson };
}

export function useFindPeople(session?: Session, preview?: ConnectionPreview, { showSavedContacts = false } = {}) {
  const webex = session?.webex;
  const account = session?.person ?? preview?.account;
  const [search, setSearch] = useState("");
  const query = search.trim();
  const isEmailSearch = query.includes("@");
  const isFullEmail = isCompleteEmail(query);
  const enabled = !!webex && (isEmailSearch ? isFullEmail : query.length >= 2);
  const load = useCallback(
    async (next: string | undefined, signal: AbortSignal, refresh: boolean) =>
      webex?.findPeople(query, isEmailSearch, next, signal, refresh) ?? { items: [] },
    [query, isEmailSearch, webex],
  );
  const page = usePages(load, { enabled, delay: 300 });
  const { savedPeople, rememberPerson } = useDirectContacts(session);
  const cachedPeople =
    enabled && !page.hasLoaded && !page.error ? webex?.getCachedPeople(query, isEmailSearch) : undefined;
  const remembered = savedPeople ?? preview?.conversations?.people ?? noPeople;
  const directory = cachedPeople?.items ?? page.items;
  const showingSuggestions = showSavedContacts && !query;
  const people = useMemo(() => {
    if (showingSuggestions) {
      return remembered
        .filter((person) => !isAccountPerson(account, person))
        .sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0))
        .slice(0, maxSuggestions);
    }
    return mergePeople(account, remembered, directory, query);
  }, [account, directory, query, remembered, showingSuggestions]);
  const avatarImages = useAvatarImages(people, session, remembered, { lookupSavedContacts: !showingSuggestions });
  const readingSavedPeople = enabled && savedPeople === undefined && !preview?.conversations;
  const nameSearchRestricted = webex?.isNameSearchRestricted ?? false;
  const isLoading =
    (page.isLoading && !cachedPeople && (isEmailSearch || !nameSearchRestricted)) ||
    (readingSavedPeople && people.length === 0);
  const noMatches =
    page.hasLoaded && !page.isLoading && !readingSavedPeople && !page.error && !page.loadMore && people.length === 0;
  const showEmailFallback =
    noMatches &&
    isFullEmail &&
    !isAccountEmail(account, query) &&
    !directory.some((person) => isAccountPerson(account, person));

  return {
    search,
    setSearch,
    query,
    isEmailSearch,
    isFullEmail,
    enabled,
    people,
    avatarImages,
    rememberPerson,
    isLoading,
    nameSearchRestricted,
    noMatches,
    showEmailFallback,
    error: page.error,
    reload: page.reload,
    loadMore: page.loadMore,
  };
}
