import { Action, ActionPanel, Color, Icon, List, Toast, showToast, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import {
  type CompletionType,
  type GameStatus,
  type LibraryItem,
  completionTypeLabels,
  gameStatusLabels,
  progressGoalLabels,
} from "./api/types";
import { listLibrary, markCompleted, setStatus } from "./api/zerometro";
import { ErrorEmptyView } from "./lib/error-view";
import { useAccountPromise } from "./lib/use-account-promise";
import { coverUrl, formatDate, formatMinutes, formatSeconds, gameUrl } from "./lib/format";
import { LogSessionAction } from "./lib/log-session";
import { startGame } from "./lib/start-game";
import { SyncSteamAction } from "./lib/sync-steam";

const STATUSES = Object.keys(gameStatusLabels) as GameStatus[];
const ALL = "all";
type Filter = GameStatus | typeof ALL;

export default function Command() {
  const [filter, setFilter] = useCachedState<Filter>("library-filter", "playing");
  const [showDetail, setShowDetail] = useCachedState("library-detail", true);
  const { data, error, isLoading, mutate, revalidate } = useAccountPromise(
    "library",
    async (status: Filter) => (await listLibrary(status === ALL ? undefined : status)).items,
    [filter],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Couldn't load your library" },
    },
  );
  // "All" deixa os arquivados de fora, como na biblioteca do site.
  const games = (data ?? []).filter((g) => filter !== ALL || g.status !== "archived");

  async function changeStatus(game: LibraryItem, status: GameStatus) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Moving ${game.name}…` });
    try {
      await mutate(setStatus(game.gameId, status));
      toast.style = Toast.Style.Success;
      toast.title = `${game.name} → ${gameStatusLabels[status]}`;
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't change the status" });
    }
  }

  async function complete(game: LibraryItem, type: CompletionType) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Marking ${game.name}…` });
    try {
      await mutate(markCompleted(game.gameId, type));
      toast.style = Toast.Style.Success;
      toast.title = `🏆 ${game.name} finished (${completionTypeLabels[type]})`;
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't mark as finished" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && games.length > 0}
      searchBarPlaceholder="Search your library"
      searchBarAccessory={
        <List.Dropdown tooltip="Status" value={filter} onChange={(value) => setFilter(value as Filter)}>
          {STATUSES.map((status) => (
            <List.Dropdown.Item key={status} title={gameStatusLabels[status]} value={status} />
          ))}
          <List.Dropdown.Item title="All" value={ALL} />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <ErrorEmptyView title="Couldn't load your library" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.GameController} title="No games here" />
      )}
      {games.map((game) => (
        <List.Item
          key={game.gameId}
          title={game.name}
          icon={coverUrl(game.coverImageId) ?? Icon.GameController}
          keywords={[game.platformPlayed, ...game.genres].filter((k): k is string => !!k)}
          accessories={showDetail ? undefined : accessories(game, filter)}
          detail={<GameDetail game={game} />}
          actions={
            <ActionPanel>
              <Action title="Start Session" icon={Icon.Play} onAction={() => startGame(game)} />
              <LogSessionAction game={game} onLogged={revalidate} />
              <Action
                title={showDetail ? "Hide Details" : "Show Details"}
                icon={Icon.Sidebar}
                shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
                onAction={() => setShowDetail(!showDetail)}
              />
              <ActionPanel.Submenu title="Change Status" icon={Icon.Switch} shortcut={Keyboard.Shortcut.Common.Save}>
                {STATUSES.filter((s) => s !== game.status).map((status) => (
                  <Action key={status} title={gameStatusLabels[status]} onAction={() => changeStatus(game, status)} />
                ))}
              </ActionPanel.Submenu>
              <ActionPanel.Submenu title="Mark as Finished" icon={Icon.Trophy}>
                {(Object.keys(completionTypeLabels) as CompletionType[]).map((type) => (
                  <Action key={type} title={completionTypeLabels[type]} onAction={() => complete(game, type)} />
                ))}
              </ActionPanel.Submenu>
              <SyncSteamAction game={game} onSynced={revalidate} />
              <Action.OpenInBrowser title="Open Page" url={gameUrl(game.igdbId)} />
              <Action.CopyToClipboard title="Copy Name" content={game.name} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function accessories(game: LibraryItem, filter: Filter): List.Item.Accessory[] {
  const list: List.Item.Accessory[] = [];
  if (filter === ALL) list.push({ tag: gameStatusLabels[game.status] });
  if (game.progress !== null) list.push({ text: percent(game.progress), tooltip: "Progress" });
  if (game.minutesPlayed > 0) {
    list.push({ text: formatMinutes(game.minutesPlayed), icon: Icon.Clock, tooltip: "Time played" });
  }
  return list;
}

function GameDetail({ game }: { game: LibraryItem }) {
  const cover = coverUrl(game.coverImageId, "cover_big");
  const ttb = game.timeToBeat;
  const ttbParts = [
    ttb?.mainSec && `Main ${formatSeconds(ttb.mainSec)}`,
    ttb?.extraSec && `+ extras ${formatSeconds(ttb.extraSec)}`,
    ttb?.completeSec && `100% ${formatSeconds(ttb.completeSec)}`,
  ].filter(Boolean);
  const markdown = [
    cover ? `<img src="${cover}" height="190" />` : "",
    game.lastNote ? `**Where I left off** (${formatDate(game.lastNote.playedOn)}): ${game.lastNote.note}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Status">
            <List.Item.Detail.Metadata.TagList.Item
              text={game.displayState === "postgame" ? "Postgame" : gameStatusLabels[game.status]}
              color={game.status === "playing" ? Color.Green : undefined}
            />
          </List.Item.Detail.Metadata.TagList>
          {game.platformPlayed && <List.Item.Detail.Metadata.Label title="Platform" text={game.platformPlayed} />}
          <List.Item.Detail.Metadata.Label
            title="Played"
            text={`${formatMinutes(game.minutesPlayed)} · ${game.sessionsCount} ${game.sessionsCount === 1 ? "session" : "sessions"}`}
          />
          {game.lastPlayedOn && (
            <List.Item.Detail.Metadata.Label title="Last session" text={formatDate(game.lastPlayedOn)} />
          )}
          {game.progress !== null && (
            <List.Item.Detail.Metadata.Label
              title={`Progress (${progressGoalLabels[game.progressGoal]})`}
              text={game.progressDone ? "Done ✓" : percent(game.progress)}
            />
          )}
          {ttbParts.length > 0 && <List.Item.Detail.Metadata.Label title="Time to beat" text={ttbParts.join(" · ")} />}
          {game.achievements && (
            <List.Item.Detail.Metadata.Label
              title="Achievements"
              text={`${game.achievements.unlocked}/${game.achievements.total}`}
            />
          )}
          {game.objectives && (
            <List.Item.Detail.Metadata.Label
              title="Objectives"
              text={`${game.objectives.unlocked}/${game.objectives.total}`}
            />
          )}
          {game.completion && (
            <List.Item.Detail.Metadata.Label
              title="Finished"
              text={[
                completionTypeLabels[game.completion.best],
                game.completion.lastCompletedOn && formatDate(game.completion.lastCompletedOn),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          )}
          {game.rating !== null && <List.Item.Detail.Metadata.Label title="Rating" text={game.rating.toFixed(1)} />}
          {game.releaseYear && <List.Item.Detail.Metadata.Label title="Release" text={String(game.releaseYear)} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;
