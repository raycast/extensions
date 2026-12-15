import { Action, ActionPanel, Color, Icon, Keyboard, List, Toast, open, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { type GameStatus, type IgdbGameSummary, type LibraryItem, gameStatusLabels } from "./api/types";
import { addToLibrary, listLibrary, searchIgdb } from "./api/zerometro";
import { ErrorEmptyView } from "./lib/error-view";
import { useAccountPromise } from "./lib/use-account-promise";
import { coverUrl, gameUrl } from "./lib/format";
import { startGame } from "./lib/start-game";

/** A busca do IGDB pede pelo menos 2 letras. */
const MIN_QUERY = 2;
/** Os status do submenu "Add As…" (Arquivado não faz sentido para um jogo novo). */
const ADD_STATUSES: GameStatus[] = ["backlog", "playing", "wishlist", "endless", "finished", "paused", "dropped"];

export default function Command() {
  const [query, setQuery] = useState("");
  const search = query.trim();
  const results = useAccountPromise("igdb-search", async (q: string) => (await searchIgdb(q)).results, [search], {
    execute: search.length >= MIN_QUERY,
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't search IGDB" },
  });
  // A biblioteca, para marcar o que já está lá (e não oferecer "Adicionar" de novo).
  const library = useAccountPromise("library", async () => (await listLibrary()).items, [], {
    failureToastOptions: { title: "Couldn't load your library" },
  });
  const owned = new Map((library.data ?? []).map((item) => [item.igdbId, item]));

  async function add(game: IgdbGameSummary, status: GameStatus, then?: "start") {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Adding ${game.name}…` });
    try {
      const { item } = await addToLibrary(game.igdbId, status);
      await library.mutate(undefined, {
        optimisticUpdate: (items) => [...(items ?? []), item],
        shouldRevalidateAfter: false,
      });
      if (then === "start") {
        await toast.hide();
        await startGame(item);
        return;
      }
      toast.style = Toast.Style.Success;
      toast.title = `${item.name} added to ${gameStatusLabels[item.status]}`;
      toast.primaryAction = { title: "Open Page", onAction: () => open(gameUrl(item.igdbId)) };
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't add the game" });
    }
  }

  const showResults = search.length >= MIN_QUERY;
  return (
    <List
      isLoading={(showResults && results.isLoading) || library.isLoading}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder="Search IGDB by game name"
    >
      {showResults && results.error && !results.data ? (
        <ErrorEmptyView title="Couldn't search IGDB" error={results.error} onRetry={results.revalidate} />
      ) : showResults ? (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="Nothing found on IGDB" />
      ) : (
        <List.EmptyView icon={Icon.GameController} title="Type a game name" />
      )}
      {showResults &&
        (results.data ?? []).map((game) => {
          const mine = owned.get(game.igdbId);
          return (
            <List.Item
              key={game.igdbId}
              title={game.name}
              subtitle={game.releaseYear ? String(game.releaseYear) : undefined}
              icon={coverUrl(game.coverImageId) ?? Icon.GameController}
              accessories={accessories(game, mine)}
              actions={mine ? <OwnedActions item={mine} /> : <AddActions game={game} add={add} />}
            />
          );
        })}
    </List>
  );
}

function AddActions({
  game,
  add,
}: {
  game: IgdbGameSummary;
  add: (game: IgdbGameSummary, status: GameStatus, then?: "start") => Promise<void>;
}) {
  return (
    <ActionPanel>
      <Action title="Add to Backlog" icon={Icon.Plus} onAction={() => add(game, "backlog")} />
      <Action title="Start Now" icon={Icon.Play} onAction={() => add(game, "playing", "start")} />
      <ActionPanel.Submenu title="Add as…" icon={Icon.List} shortcut={Keyboard.Shortcut.Common.Save}>
        {ADD_STATUSES.map((status) => (
          <Action key={status} title={gameStatusLabels[status]} onAction={() => add(game, status)} />
        ))}
      </ActionPanel.Submenu>
      <Action.OpenInBrowser title="View Page" url={gameUrl(game.igdbId)} />
    </ActionPanel>
  );
}

function OwnedActions({ item }: { item: LibraryItem }) {
  return (
    <ActionPanel>
      <Action.OpenInBrowser title="Open Page" url={gameUrl(item.igdbId)} />
      <Action title="Start Session" icon={Icon.Play} onAction={() => startGame(item)} />
    </ActionPanel>
  );
}

function accessories(game: IgdbGameSummary, mine: LibraryItem | undefined): List.Item.Accessory[] {
  const list: List.Item.Accessory[] = [];
  if (game.gameType && game.gameType !== "Game") list.push({ tag: game.gameType, tooltip: "Type on IGDB" });
  if (game.platforms.length > 0) {
    const shown = game.platforms.slice(0, 3).join(", ");
    list.push({
      text: game.platforms.length > 3 ? `${shown} +${game.platforms.length - 3}` : shown,
      tooltip: game.platforms.join(", "),
    });
  }
  if (mine) {
    list.push({
      tag: { value: gameStatusLabels[mine.status], color: Color.Green },
      icon: Icon.CheckCircle,
      tooltip: "Already in your library",
    });
  }
  return list;
}
