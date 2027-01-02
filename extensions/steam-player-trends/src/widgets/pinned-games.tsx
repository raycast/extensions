import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  LocalStorage,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import {
  byPlayers,
  communityIconUrl,
  countTooltip,
  fetchCount,
  History,
  historyKey,
  noCountTooltip,
  steamDbUrl,
  StoreItem,
  trendAccessory,
} from "../steam";

async function loadGame(game: StoreItem) {
  // Any failure (offline, a non-JSON page from Steam, bad saved data) leaves its part empty instead of
  // failing the whole load, which would stop the widget from ever reloading.
  const [count, icon, history] = await Promise.all([
    fetchCount(game.id).catch(() => undefined),
    communityIconUrl(game.id).catch(() => undefined),
    LocalStorage.getItem<string>(historyKey(game.id))
      .then((saved) => (saved ? (JSON.parse(saved) as History) : undefined))
      .catch(() => undefined),
  ]);
  return { game, count, icon, trend: trendAccessory(count, history), tooltip: countTooltip(history) };
}

const readPinned = async () => (await LocalStorage.getItem<string>("pinned-games")) ?? "[]";

// Up to 3 pinned games, with their counts loaded in the same step so the widget never reports
// "done loading" in between. Three rows fill one column of the card. `json` is what was read,
// so the widget can tell when the pins change.
async function loadPinnedGames() {
  const json = await readPinned();
  const pins: StoreItem[] = JSON.parse(json);
  // Most players first needs the count of every pin before it can pick 3.
  const mostPlayers = getPreferenceValues<Preferences.Widgets.PinnedGames>().order === "players";
  const games = await Promise.all((mostPlayers ? pins : pins.slice(0, 3)).map(loadGame));
  if (mostPlayers) games.sort(byPlayers);
  return { json, games: games.slice(0, 3) };
}

// Opens the search command, where pins can be added, removed and reordered.
const configureAction = (
  <Action
    title="Configure"
    icon={Icon.Gear}
    onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
  />
);

export default function PinnedGames() {
  const { data, isLoading, error, revalidate } = usePromise(loadPinnedGames);

  // Raycast keeps a visible widget running instead of reloading it, so check every second
  // whether the search command changed the pins, and reload when it did or the last load is a minute old.
  // A failed load leaves no data, so it's only tried again after the minute.
  useEffect(() => {
    if (isLoading) return;
    const loadedAt = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - loadedAt > 60_000 || (data && (await readPinned()) !== data.json)) revalidate();
    }, 1000);
    return () => clearInterval(timer);
  }, [data, isLoading]);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {data?.games[0] && <Action.OpenInBrowser title="Open in SteamDB" url={steamDbUrl(data.games[0].game.id)} />}
          {error && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {configureAction}
        </ActionPanel>
      }
    >
      {data?.games.map(({ game, count, icon, trend, tooltip }) => (
        <Widget.List.Item
          key={game.id}
          id={String(game.id)}
          icon={icon ? { source: icon, fallback: game.tiny_image } : game.tiny_image}
          title={game.name}
          accessories={[
            ...(trend ? [{ icon: trend.icon, tooltip: trend.tooltip }] : []),
            // Widget accessories have no tag background, so the count gets the arrow's colour as text colour.
            count === undefined
              ? { text: "n/a", tooltip: noCountTooltip }
              : {
                  text: { value: `${count.toLocaleString()} players`, color: trend?.color },
                  tooltip,
                },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open in SteamDB" url={steamDbUrl(game.id)} />
              {configureAction}
            </ActionPanel>
          }
        />
      ))}
      {error ? (
        <Widget.EmptyState title="Couldn't load your pinned games" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No pinned games" subtitle="Pin one from the actions menu in Steam Player Trends" />
      )}
    </Widget.List>
  );
}
