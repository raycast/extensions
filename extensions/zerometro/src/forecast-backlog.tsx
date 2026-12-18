import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { type ReactElement, useState } from "react";
import type { BacklogForecast, ForecastFinish, ForecastGame, ForecastQuery, ForecastSkipped } from "./api/types";
import { getForecast } from "./api/zerometro";
import { ErrorEmptyView } from "./lib/error-view";
import { useAccountPromise } from "./lib/use-account-promise";
import { coverUrl, formatDate, formatMinutes, gameUrl, siteUrl } from "./lib/format";
import { startGame } from "./lib/start-game";
import { SyncSteamAction } from "./lib/sync-steam";

// As combinações do filtro: quais status entram e se a meta é só a história.
const VIEWS: Record<string, { title: string; query: ForecastQuery }> = {
  default: { title: "Playing + Backlog", query: {} },
  main: { title: "Main Story Only", query: { goal: "main" } },
  paused: { title: "With Paused", query: { statuses: ["playing", "backlog", "paused"] } },
  "paused-main": {
    title: "With Paused, Main Story Only",
    query: { statuses: ["playing", "backlog", "paused"], goal: "main" },
  },
};

const STATUS_LABELS = { playing: "Playing", backlog: "Backlog", paused: "Paused" } as const;

export default function Command() {
  const [view, setView] = useCachedState("forecast-view", "default");
  // "E se eu largar esse?": jogos tirados da conta só nesta abertura do comando.
  const [exclude, setExclude] = useState<number[]>([]);
  const query = { ...(VIEWS[view] ?? VIEWS.default).query, exclude };
  const { data, error, isLoading, revalidate } = useAccountPromise(
    "forecast",
    (q: ForecastQuery) => getForecast(q),
    [query],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Couldn't calculate the forecast" },
    },
  );

  const toggle = (gameId: number) =>
    setExclude((ids) => (ids.includes(gameId) ? ids.filter((id) => id !== gameId) : [...ids, gameId]));

  const gameActions = (game: { gameId: number; igdbId: number; name: string }, excluded: boolean) => (
    <ActionPanel>
      <Action
        title={excluded ? "Include in Forecast" : "Exclude from Forecast"}
        icon={excluded ? Icon.PlusCircle : Icon.MinusCircle}
        onAction={() => toggle(game.gameId)}
      />
      <Action title="Start Session" icon={Icon.Play} onAction={() => startGame(game)} />
      <SyncSteamAction game={game} onSynced={revalidate} />
      <Action.OpenInBrowser title="Open Page" url={gameUrl(game.igdbId)} />
      {exclude.length > 0 && (
        <Action title="Include All in Forecast" icon={Icon.ArrowCounterClockwise} onAction={() => setExclude([])} />
      )}
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter games"
      searchBarAccessory={
        <List.Dropdown tooltip="What goes into the forecast" value={view} onChange={setView}>
          {Object.entries(VIEWS).map(([value, { title }]) => (
            <List.Dropdown.Item key={value} title={title} value={value} />
          ))}
        </List.Dropdown>
      }
    >
      {error && !data && <ErrorEmptyView title="Couldn't calculate the forecast" error={error} onRetry={revalidate} />}
      {data && (
        <>
          <List.Section title="Summary">
            <Summary forecast={data} />
          </List.Section>
          <List.Section title="In the Forecast" subtitle={String(data.games.length)}>
            {data.games.map((game) => (
              <List.Item
                key={game.gameId}
                title={game.name}
                subtitle={statusLabel(game)}
                icon={coverUrl(game.coverImageId) ?? Icon.GameController}
                accessories={gameAccessories(game, data.today)}
                actions={gameActions(game, false)}
              />
            ))}
          </List.Section>
          <SkippedSection
            title="No Time Estimate"
            games={data.unknown}
            hint="No time on IGDB: set an hours goal on the site"
            actions={(g) => gameActions(g, false)}
          />
          <SkippedSection
            title="Excluded"
            games={data.excluded}
            hint="Excluded from the forecast"
            actions={(g) => gameActions(g, true)}
          />
          {data.endless.length > 0 && (
            <List.Section
              title="Endless (Outside Your Pace)"
              subtitle={`${formatMinutes(data.endlessMinutesPerDay)}/day`}
            >
              {data.endless.map((game) => (
                <List.Item
                  key={game.gameId}
                  title={game.name}
                  icon={coverUrl(game.coverImageId) ?? Icon.GameController}
                  accessories={[{ text: `${formatMinutes(game.minutesPerDay)}/day`, icon: Icon.Clock }]}
                  actions={
                    <ActionPanel>
                      <Action.OpenInBrowser title="Open Page" url={gameUrl(game.igdbId)} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

function Summary({ forecast }: { forecast: BacklogForecast }) {
  const { finish, optimistic, pessimistic, habit, withoutEndless, today } = forecast;
  const range =
    optimistic.on && pessimistic.on && optimistic.on !== pessimistic.on
      ? `between ${formatDate(optimistic.on, today)} and ${formatDate(pessimistic.on, today)}`
      : undefined;
  const items = [
    <List.Item
      key="fim"
      title={finishTitle(finish, habit.days, today)}
      subtitle={range}
      icon={{ source: Icon.Flag, tintColor: Color.Orange }}
      accessories={[
        { text: `${formatMinutes(forecast.totalRemainingMinutes)} left`, tooltip: "Time remaining" },
        {
          text: `${formatMinutes(habit.dailyAverage)}/day`,
          icon: Icon.Clock,
          tooltip: habit.sparse ? "Pace (not much history yet)" : "Pace over the last 8 weeks",
        },
      ]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Forecast on the Site" url={siteUrl("/forecast")} />
        </ActionPanel>
      }
    />,
  ];
  if (withoutEndless?.on && withoutEndless.on !== finish.on) {
    items.push(
      <List.Item
        key="sem-fim"
        title={`Without Endless games: ${formatDate(withoutEndless.on, today)}`}
        subtitle={`if their ${formatMinutes(forecast.endlessMinutesPerDay)}/day went to the backlog`}
        icon={Icon.LightBulb}
      />,
    );
  }
  return <>{items}</>;
}

function SkippedSection({
  title,
  games,
  hint,
  actions,
}: {
  title: string;
  games: ForecastSkipped[];
  hint: string;
  actions: (game: ForecastSkipped) => ReactElement;
}) {
  if (games.length === 0) return null;
  return (
    <List.Section title={title} subtitle={String(games.length)}>
      {games.map((game) => (
        <List.Item
          key={game.gameId}
          title={game.name}
          subtitle={statusLabel(game)}
          icon={coverUrl(game.coverImageId) ?? Icon.GameController}
          accessories={[{ text: hint }]}
          actions={actions(game)}
        />
      ))}
    </List.Section>
  );
}

function finishTitle(finish: ForecastFinish, habitDays: number, today?: string) {
  if (finish.on) return `Done by ${formatDate(finish.on, today)}`;
  return habitDays === 0 ? "No recent sessions to measure your pace" : "More than 3 years at your current pace";
}

function statusLabel(game: { status: keyof typeof STATUS_LABELS; queueRank: number | null }) {
  return game.queueRank ? `${STATUS_LABELS[game.status]} · #${game.queueRank}` : STATUS_LABELS[game.status];
}

function gameAccessories(game: ForecastGame, today: string): List.Item.Accessory[] {
  const list: List.Item.Accessory[] = [
    {
      text: `${formatMinutes(game.remainingMinutes)} left`,
      tooltip: game.overtime
        ? "Past the estimated time: counts a minimum remainder"
        : `Goal: ${formatMinutes(game.targetMinutes)} (${game.source === "hours" ? "your hours" : "IGDB"})`,
    },
  ];
  if (game.startOn)
    list.push({ text: `starts ${formatDate(game.startOn, today)}`, tooltip: "Starts when another one finishes" });
  list.push(
    game.finishOn
      ? { tag: { value: formatDate(game.finishOn, today), color: Color.Green }, tooltip: "Done by" }
      : { tag: "> 3 years" },
  );
  return list;
}
