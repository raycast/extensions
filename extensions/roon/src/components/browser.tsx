import { Action, ActionPanel, Grid, Icon, List, showToast, Toast } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type BrowseApi,
  type BrowseItem,
  type BrowseList,
  BrowseSession,
  canQueue,
  filterItems,
  type Hierarchy,
  PAGE,
  playedFor,
  playlistCovers,
  itemId,
  searcher,
} from "../browse";
import { findCovers, type LibraryPictures, libraryPictures } from "../covers";
import { iconFor, isService, tileFor } from "../icons";
import { isAlbumList, linkable } from "../music";
import type { Roon } from "../roon";
import { explain, showFailure } from "../run";
import { useRoon } from "../use-roon";
import { noZone } from "../view";
import { ToggleCovers, useHasCovers } from "./album-view";
import { CreateQuicklink } from "./create-quicklink";
import { MoreActions } from "./more-actions";
import { NotConnected } from "./not-connected";
import { type CurrentZone, useCurrentZone, ZoneDropdown } from "./zone-dropdown";

type Shared = {
  api: BrowseApi;
  hierarchy: Hierarchy;
  session: BrowseSession;
  search: ReturnType<typeof searcher>;
  imageUrl: Roon["imageUrl"];
  library: () => Promise<LibraryPictures>;
  // Where music goes. Kept while the connection is lost, so that playing something then reports that and not a missing zone.
  current: CurrentZone;
  // The text of the search that led to what is shown.
  query?: string;
};
type Connected = { shared: Shared; isOffline: boolean; isConnected: boolean };
// Search results come with the session and the text they belong to.
type Level = { list?: BrowseList; items: BrowseItem[]; session?: BrowseSession; query?: string };

type Empty = { title: string; description: string };
type BrowserProps = { hierarchy: Hierarchy; placeholder: string; initialText?: string; empty?: Empty };

export function Browser({ hierarchy, placeholder, initialText, empty }: BrowserProps) {
  const state = useRoon();
  const { roon, isLoading } = state;
  const current = useCurrentZone(state);

  const connected = useRef(false);
  connected.current ||= !!roon;
  const wasConnected = connected.current;

  const shared = useMemo<Shared | undefined>(
    () => {
      if (!roon) return undefined;
      let library: Promise<LibraryPictures> | undefined;
      const zoneId = () => current.get().zone?.zone_id;
      const newSession = () => new BrowseSession(roon, hierarchy, zoneId);
      return {
        api: roon,
        hierarchy,
        session: newSession(),
        search: searcher(newSession),
        imageUrl: roon.imageUrl,
        // Loaded once, and only when a list needs it.
        library: () =>
          (library ??= libraryPictures(roon).catch((error) => {
            library = undefined;
            throw error;
          })),
        current,
      };
    },
    // `roon` changes with every zone update, but its functions stay valid, so the browsing position is kept.
    [wasConnected, hierarchy],
  );

  // The list is there before the connection, so that text typed right away is not lost.
  const isOffline = !shared && !isLoading;
  return hierarchy === "search" ? (
    <Search
      shared={shared}
      isOffline={isOffline}
      isConnected={!!roon}
      placeholder={placeholder}
      initialText={initialText}
    />
  ) : (
    <LevelView
      shared={shared}
      isOffline={isOffline}
      isConnected={!!roon}
      placeholder={placeholder}
      empty={empty}
      load={({ session }) => session.root()}
    />
  );
}

// Roon takes seconds for each search, so it only gets the text once typing pauses.
const TYPING_PAUSE = 350;

function Search({ initialText = "", ...props }: Omit<BrowserProps, "hierarchy"> & Partial<Connected>) {
  const [text, setText] = useState(initialText);
  const [query, setQuery] = useState(initialText.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <LevelView
      {...props}
      query={query}
      isTyping={text.trim() !== query}
      onQuery={setText}
      load={async ({ search }, isStale) => (query ? { ...(await search(query, isStale)), query } : { items: [] })}
    />
  );
}

function LevelView(props: {
  shared?: Shared;
  isOffline?: boolean;
  isConnected?: boolean;
  isTyping?: boolean;
  placeholder?: string;
  title?: string;
  inService?: boolean;
  empty?: Empty;
  query?: string;
  onQuery?: (text: string) => void;
  load: (shared: Shared, isStale: () => boolean) => Promise<Level>;
}) {
  const { shared, isOffline, isConnected, isTyping, placeholder = "Filter", title, inService, empty } = props;
  const { query, onQuery, load } = props;
  const [level, setLevel] = useState<Level>({ items: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [visible, setVisible] = useState(PAGE);
  const failedFilter = useRef<string>(undefined);
  const [failure, setFailure] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    failedFilter.current = undefined;
    setAttempt((count) => count + 1);
  };

  // A list that could not load while Roon was away loads as soon as it is back.
  useEffect(() => {
    if (isConnected && failure) retry();
  }, [isConnected]);

  // Not usePromise: a filter appends the whole rest of the list, and when loading more fails, the hook would drop what is
  // already shown. Nothing is cached, because Roon's item keys only work while this list is open.
  useEffect(() => {
    if (!shared) return;
    let stale = false;
    setIsLoading(true);
    setFailure(undefined);
    load(shared, () => stale)
      .then(
        (next) => {
          if (!stale) setLevel(next);
        },
        (error) => {
          if (stale) return;
          // What was there belongs to an earlier search.
          setLevel({ items: [] });
          setFailure(explain(error));
          showFailure(error);
        },
      )
      .finally(() => {
        if (!stale) setIsLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [shared, query, attempt]);

  const { list, items, session, query: searched } = level;
  // What is on screen keeps working while the next search runs.
  const own = useMemo(() => shared && session && { ...shared, session, query: searched }, [shared, session]) ?? shared;
  const [covers, setCovers] = useState(new Map<string, string>());
  const hasPlaylists = !inService && list?.title.toLowerCase() === "playlists";
  useEffect(() => {
    if (!shared || !hasPlaylists) return;
    let stale = false;
    // Without covers the list still works, so a failure is not reported.
    playlistCovers(
      shared.api,
      (next) => {
        if (!stale) setCovers(next);
      },
      () => stale,
    ).catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [shared, hasPlaylists]);
  // Goes up when the user comes back to this list, to look for the covers still missing.
  const [returns, setReturns] = useState(0);
  // Looking for them moves the position in Roon, which belongs to the view that has been opened from here.
  const isCovered = useRef(false);
  useEffect(() => {
    if (!own || !list || hasPlaylists || isCovered.current) return;
    let stale = false;
    findCovers(
      own.api,
      own.session,
      { list, items: items.filter((item) => !covers.has(itemId(item))) },
      own.library,
      (next) => {
        if (!stale) setCovers((current) => new Map([...current, ...next]));
      },
      () => stale,
    ).catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [own, items, hasPlaylists, returns]);
  const isComplete = !list || items.length >= list.count;
  const extend = async (fetch: (list: BrowseList) => Promise<BrowseItem[]>) => {
    if (!list || isComplete || isLoading) return;
    setIsLoading(true);
    try {
      const more = await fetch(list);
      setLevel((current) => (current.list === list ? { ...current, items: [...current.items, ...more] } : current));
      setFailure(undefined);
    } catch (error) {
      failedFilter.current = filter;
      // The rest was not searched, so "Nothing Found" would be wrong.
      if (filter.trim()) setFailure(explain(error));
      await showFailure(error);
    } finally {
      setIsLoading(false);
    }
  };

  // A filter over the loaded part alone would miss everything further down, so filtering loads the whole list.
  useEffect(() => {
    // After a failure, the next change of the text tries again.
    if (filter.trim() && filter !== failedFilter.current) extend((current) => own!.session.rest(current, items.length));
  }, [filter, isLoading]);

  const loadMore = () => {
    setVisible(visible + PAGE);
    if (!filter.trim()) extend((current) => own!.session.more(current.level, items.length));
  };

  // Roon closes a list of actions or stations once one has been run, so the next one needs the list again.
  const reopening = useRef<Promise<Level | undefined>>(undefined);
  const reopen = async () => {
    setIsLoading(true);
    // If that fails the old list stays, because what the user asked for has worked.
    reopening.current = load(own!, () => false).catch(() => undefined);
    const next = await reopening.current;
    if (next) setLevel(next);
    reopening.current = undefined;
    setIsLoading(false);
  };

  const play = async (item: BrowseItem, wanted?: string, done?: string) => {
    // Read once, so that the message names the zone the music goes to.
    const { zone, zones, chosen } = own!.current.get();
    if (!zone) return showFailure(noZone(zones, chosen));
    const toast = await showToast({ style: Toast.Style.Animated, title: item.title });
    try {
      // The keys of the closed list no longer work, so a press from before it was back takes the same item in the new one.
      const next = await reopening.current;
      const current = next?.items.find((other) => itemId(other) === itemId(item)) ?? item;
      const played = playedFor(current, next?.items ?? items, wanted);
      const action = await own!.session.play(played, list!.level, zone.zone_id, wanted);
      toast.style = Toast.Style.Success;
      toast.message = `${done ?? action} in ${zone.display_name}`;
      if (item.hint === "action" && list!.level) await reopen();
    } catch (error) {
      await showFailure(error);
    }
  };

  const isAlbums = useMemo(() => !onQuery && isAlbumList(items), [items]);
  const hasCovers = useHasCovers() && isAlbums;

  const actionsFor = (item: BrowseItem) => {
    const isAction = item.hint === "action";
    const playNow = (
      <Action key="play" title={isAction ? item.title : "Play Now"} icon={Icon.Play} onAction={() => play(item)} />
    );
    const open = (
      <Action.Push
        key="open"
        title={item.hint === "action_list" ? "Show Options" : "Open"}
        icon={item.hint === "action_list" ? Icon.CircleEllipsis : Icon.ArrowRight}
        onPush={() => {
          isCovered.current = true;
        }}
        onPop={() => {
          isCovered.current = false;
          setReturns((count) => count + 1);
        }}
        target={
          <LevelView
            shared={own}
            title={item.title}
            inService={inService || isService(item)}
            load={({ session }) => session.open(item, list!.level)}
          />
        }
      />
    );
    const { hierarchy, current, query: search } = own!;
    const music = linkable(item, list!, { hierarchy, inService, search });
    const link = music ? (
      <ActionPanel.Section key="link">
        <CreateQuicklink music={music} zones={current.get().zones} />
      </ActionPanel.Section>
    ) : null;
    if (isAction) return [playNow, link];
    // Categories such as Albums have no picture and nothing to queue.
    const more =
      item.hint === "action_list" || item.image_key ? (
        <MoreActions key="more" canQueue={canQueue(item, items)} onAction={(name, done) => play(item, name, done)} />
      ) : null;
    const view = isAlbums ? <ToggleCovers key="view" /> : null;
    return item.hint === "action_list" ? [playNow, open, more, link, view] : [open, playNow, more, link, view];
  };

  // Search has its own command, so entries that ask for text are left out.
  const found = filterItems(
    items.filter((item) => item.item_key && item.hint !== "header" && !item.input_prompt),
    filter,
  );
  const shown = found.slice(0, visible);
  const isEmpty = !!list && !items.length && !isLoading;
  const hasNoAlbums = list?.subtitle === "0 Albums";
  const view = {
    isLoading: !isOffline && (isLoading || isTyping),
    navigationTitle: title,
    searchBarPlaceholder: placeholder,
    searchBarAccessory: shared && <ZoneDropdown current={shared.current} />,
    filtering: false,
    onSearchTextChange:
      onQuery ??
      ((text: string) => {
        setFilter(text);
        setVisible(PAGE);
      }),
    throttle: !!onQuery,
    pagination: {
      pageSize: PAGE,
      hasMore: visible < found.length || (!filter.trim() && !isComplete),
      onLoadMore: loadMore,
    },
  };
  const rows = shown.map((item, index) => ({
    // Not the item key, which changes when the list is loaded again, and the selection would go back to the top.
    key: `${itemId(item)}-${index}`,
    item,
    // The albums of an artist all name that artist again.
    subtitle: item.subtitle === list?.title ? undefined : (item.subtitle ?? undefined),
    actions: item.item_key ? <ActionPanel>{actionsFor(item)}</ActionPanel> : undefined,
  }));
  const nothing = isOffline ? (
    <NotConnected />
  ) : failure && !isLoading && !isTyping ? (
    <List.EmptyView
      icon={Icon.Warning}
      title="Could Not Load"
      description={failure}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
        </ActionPanel>
      }
    />
  ) : (
    <List.EmptyView
      icon={Icon.MagnifyingGlass}
      title={
        onQuery && !query && !isTyping
          ? "Search Roon"
          : isLoading || isTyping
            ? onQuery
              ? "Searching"
              : "Loading"
            : isEmpty && empty
              ? empty.title
              : "Nothing Found"
      }
      description={isEmpty ? empty?.description : undefined}
    />
  );

  // Raycast keeps the typed text when one takes the place of the other.
  if (hasCovers) {
    return (
      <Grid {...view} columns={5} fit={Grid.Fit.Fill}>
        {rows.map(({ key, item, subtitle, actions }) => (
          <Grid.Item
            key={key}
            title={item.title}
            subtitle={subtitle}
            // A tile cuts long titles off.
            content={{
              value: tileFor(item, shared!.imageUrl),
              tooltip: [item.title, item.subtitle].filter(Boolean).join("\n"),
            }}
            actions={actions}
          />
        ))}
        {nothing}
      </Grid>
    );
  }
  return (
    <List {...view}>
      {rows.map(({ key, item, subtitle, actions }) => (
        <List.Item
          key={key}
          title={item.title}
          subtitle={subtitle}
          accessories={hasNoAlbums ? [{ text: "No albums in your library" }] : undefined}
          icon={iconFor(
            { ...item, image_key: item.image_key ?? covers.get(itemId(item)) },
            list,
            shared!.imageUrl,
            inService,
          )}
          actions={actions}
        />
      ))}
      {nothing}
    </List>
  );
}
