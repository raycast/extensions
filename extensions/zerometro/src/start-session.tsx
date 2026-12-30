import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { type GameStatus, type LibraryItem, gameStatusLabels } from "./api/types";
import { getTimer, listLibrary } from "./api/zerometro";
import { ErrorEmptyView } from "./lib/error-view";
import { useAccountPromise } from "./lib/use-account-promise";
import { coverUrl, gameUrl } from "./lib/format";
import { LogSessionAction } from "./lib/log-session";
import { startGame } from "./lib/start-game";
import { SyncSteamAction } from "./lib/sync-steam";

/** Seções na ordem em que aparecem; o resto (zerados, abandonados…) vai para "Other". */
const SECTIONS: GameStatus[] = ["playing", "endless", "backlog", "paused"];

export default function Command() {
  const library = useAccountPromise("library", async () => (await listLibrary()).items, [], {
    failureToastOptions: { title: "Couldn't load your library" },
  });
  const timer = useAccountPromise("timer", () => getTimer(), []);
  const activeGameId = timer.data?.active?.gameId;

  const games = (library.data ?? []).filter((g) => g.status !== "archived");
  const byRecent = (a: LibraryItem, b: LibraryItem) => b.updatedAt.localeCompare(a.updatedAt);
  const sections = [
    ...SECTIONS.map((status) => ({
      title: gameStatusLabels[status],
      items: games.filter((g) => g.status === status).sort(byRecent),
    })),
    { title: "Other", items: games.filter((g) => !SECTIONS.includes(g.status)).sort(byRecent) },
  ];

  return (
    <List isLoading={library.isLoading} searchBarPlaceholder="Which game?">
      {library.error && !library.data ? (
        <ErrorEmptyView title="Couldn't load your library" error={library.error} onRetry={library.revalidate} />
      ) : (
        <List.EmptyView icon={Icon.GameController} title="No games in your library" />
      )}
      {sections.map((section) => (
        <List.Section key={section.title} title={section.title} subtitle={String(section.items.length)}>
          {section.items.map((game) => (
            <List.Item
              key={game.gameId}
              title={game.name}
              icon={coverUrl(game.coverImageId) ?? Icon.GameController}
              keywords={game.platformPlayed ? [game.platformPlayed] : undefined}
              accessories={[
                ...(game.gameId === activeGameId
                  ? [{ tag: { value: "Running", color: Color.Green }, icon: Icon.Clock }]
                  : []),
                ...(game.platformPlayed ? [{ text: game.platformPlayed }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action title="Start Session" icon={Icon.Play} onAction={() => startGame(game)} />
                  <LogSessionAction game={game} />
                  <SyncSteamAction game={game} onSynced={library.revalidate} />
                  <Action.OpenInBrowser title="Open Page" url={gameUrl(game.igdbId)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
