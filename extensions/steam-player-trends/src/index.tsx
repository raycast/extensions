import { Action, ActionPanel, Color, Icon, Keyboard, List, LocalStorage } from "@raycast/api";
import { showFailureToast, useFetch } from "@raycast/utils";
import { useEffect, useState } from "react";
import {
  changeGames,
  countTooltip,
  History,
  historyKey,
  noCountTooltip,
  playersUrl,
  PlayersResponse,
  steamDbUrl,
  StoreItem,
  trendAccessory,
} from "./steam";

type SearchResponse = { items: (StoreItem & { type: string })[] };

// A game list kept in LocalStorage (the widget reads it too). A change shows once it is
// saved, so the list never differs from what the widget and the next launch read.
function useStoredGames(key: string) {
  const [games, setGames] = useState<StoreItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    LocalStorage.getItem<string>(key).then((v) => {
      setGames(JSON.parse(v ?? "[]"));
      setLoaded(true);
    });
  }, []);
  const update = (change: (games: StoreItem[]) => StoreItem[]) =>
    changeGames(key, change).then(setGames, (error) => showFailureToast(error, { title: "Couldn't save your games" }));
  return [games, update, loaded] as const;
}

function GameItem({
  game,
  history,
  isPinned,
  onTogglePin,
  onRemoveRecent,
  onMoveUp,
  onMoveDown,
}: {
  game: StoreItem;
  history?: History;
  isPinned: boolean;
  onTogglePin: () => void;
  onRemoveRecent?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const { data, isLoading } = useFetch<PlayersResponse>(
    playersUrl(game.id),
    // Steam answers with an error for apps without player stats (DLC, soundtracks); the list shows "n/a" instead.
    // The URL changes every minute; keeping the old count stops the rows from flashing to a spinner.
    { onError: () => {}, keepPreviousData: true },
  );
  const count = data?.response?.player_count;
  const trend = trendAccessory(count, history);

  return (
    <List.Item
      id={String(game.id)}
      title={game.name}
      icon={game.tiny_image}
      accessories={[
        ...(trend ? [{ icon: trend.icon, tooltip: trend.tooltip }] : []),
        count !== undefined
          ? {
              tag: { value: count.toLocaleString(), color: trend?.color ?? Color.Green },
              tooltip: countTooltip(history),
            }
          : isLoading
            ? { icon: Icon.CircleProgress, tooltip: "Loading" }
            : { text: "n/a", tooltip: noCountTooltip },
      ]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in SteamDB" url={steamDbUrl(game.id)} />
          <Action.OpenInBrowser title="Open Steam Store Page" url={`https://store.steampowered.com/app/${game.id}`} />
          {count !== undefined && <Action.CopyToClipboard title="Copy Player Count" content={String(count)} />}
          <Action
            title={isPinned ? "Unpin from Widget" : "Pin to Widget"}
            icon={isPinned ? Icon.PinDisabled : Icon.Pin}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={onTogglePin}
          />
          {onMoveUp && (
            <Action
              title="Move Pin Higher"
              icon={Icon.ArrowUp}
              shortcut={Keyboard.Shortcut.Common.MoveUp}
              onAction={onMoveUp}
            />
          )}
          {onMoveDown && (
            <Action
              title="Move Pin Lower"
              icon={Icon.ArrowDown}
              shortcut={Keyboard.Shortcut.Common.MoveDown}
              onAction={onMoveDown}
            />
          )}
          {onRemoveRecent && (
            <Action
              title="Remove from Recent Searches"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={onRemoveRecent}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recent, updateRecent, recentLoaded] = useStoredGames("recent-games");
  const [pinned, updatePinned, pinnedLoaded] = useStoredGames("pinned-games");
  // Saved readings of every game (from Record Player Counts), read once for the 48h trend arrows.
  const [stored, setStored] = useState<Record<string, string>>();
  useEffect(() => {
    LocalStorage.allItems<Record<string, string>>().then(setStored);
  }, []);
  // playersUrl changes every minute, but only a render picks that up, so an open list re-renders each minute.
  const [, setMinute] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const isPinned = (game: StoreItem) => pinned.some((p) => p.id === game.id);
  // Swaps a pinned game with its neighbour; the widget shows pins in this order unless set to most players first.
  const movePin = (game: StoreItem, by: -1 | 1) =>
    updatePinned((list) => {
      const i = list.findIndex((p) => p.id === game.id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const item = (game: StoreItem) => (
    <GameItem
      key={game.id}
      game={game}
      history={stored?.[historyKey(game.id)] ? JSON.parse(stored[historyKey(game.id)]) : undefined}
      isPinned={isPinned(game)}
      onTogglePin={() =>
        updatePinned((list) =>
          list.some((p) => p.id === game.id) ? list.filter((p) => p.id !== game.id) : [...list, game],
        )
      }
      onRemoveRecent={
        recent.some((r) => r.id === game.id)
          ? () => updateRecent((list) => list.filter((r) => r.id !== game.id))
          : undefined
      }
      onMoveUp={pinned.findIndex((p) => p.id === game.id) > 0 ? () => movePin(game, -1) : undefined}
      onMoveDown={
        isPinned(game) && pinned.findIndex((p) => p.id === game.id) < pinned.length - 1
          ? () => movePin(game, 1)
          : undefined
      }
    />
  );
  const searching = query.trim().length > 1;
  const { data, isLoading, error, revalidate } = useFetch<SearchResponse>(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&cc=us&l=en`,
    { execute: searching, keepPreviousData: true },
  );
  // Steam also returns packages ("sub"), whose ids are not game ids.
  const results = (data?.items ?? []).filter((g) => g.type === "app").slice(0, 10);

  // A game counts as searched once it stays selected for 2 seconds, so half-typed queries are not saved.
  useEffect(() => {
    const game = searching ? results.find((g) => String(g.id) === selectedId) : undefined;
    if (!game) return;
    const timer = setTimeout(
      () => updateRecent((list) => [game, ...list.filter((r) => r.id !== game.id)].slice(0, 10)),
      2000,
    );
    return () => clearTimeout(timer);
  }, [selectedId, data]);

  return (
    <List
      isLoading={isLoading || !recentLoaded || !pinnedLoaded || !stored}
      onSearchTextChange={setQuery}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder="Search Steam games..."
      throttle
    >
      {/* Rows wait for the readings, so arrows don't flash "no readings" first. */}
      {!stored ? null : searching && error && results.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't search Steam"
          description={`Check your internet connection and try again. ${error.message}`}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : searching ? (
        results.map(item)
      ) : (
        <>
          <List.Section title="Pinned to Widget" subtitle="The widget shows 3; choose the order in its settings">
            {pinned.map(item)}
          </List.Section>
          <List.Section title="Recent Searches">{recent.filter((g) => !isPinned(g)).map(item)}</List.Section>
        </>
      )}
    </List>
  );
}
