import { Action, ActionPanel, Color, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { getStandings } from "./api";
import { Squad } from "./components/squad";
import { LoadErrorView } from "./components/load-error";
import { clubUrl } from "./lib/clubs";
import { openCommand } from "./lib/launch";
import { Standing } from "./types";

const CURRENT = "current";

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

const StandingDetail = ({ standing }: { standing: Standing }) => (
  <List.Item.Detail
    metadata={
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label title={standing.club.name} icon={standing.club.logo} />
        {standing.zone && (
          <List.Item.Detail.Metadata.TagList title="Zone">
            <List.Item.Detail.Metadata.TagList.Item text={standing.zone.label} color={standing.zone.color} />
          </List.Item.Detail.Metadata.TagList>
        )}
        <List.Item.Detail.Metadata.Separator />
        <List.Item.Detail.Metadata.Label title="Position" text={String(standing.rank)} />
        <List.Item.Detail.Metadata.Label title="Points" text={String(standing.points)} />
        {standing.deductions > 0 && (
          <List.Item.Detail.Metadata.Label title="Points deducted" text={String(standing.deductions)} />
        )}
        <List.Item.Detail.Metadata.Separator />
        <List.Item.Detail.Metadata.Label title="Played" text={String(standing.played)} />
        <List.Item.Detail.Metadata.Label title="Won" text={String(standing.won)} />
        <List.Item.Detail.Metadata.Label title="Drawn" text={String(standing.drawn)} />
        <List.Item.Detail.Metadata.Label title="Lost" text={String(standing.lost)} />
        <List.Item.Detail.Metadata.Separator />
        <List.Item.Detail.Metadata.Label title="Goals for" text={String(standing.goalsFor)} />
        <List.Item.Detail.Metadata.Label title="Goals against" text={String(standing.goalsAgainst)} />
        <List.Item.Detail.Metadata.Label title="Goal difference" text={signed(standing.goalDifference)} />
      </List.Item.Detail.Metadata>
    }
  />
);

export default function Standings() {
  const { club: favorite } = getPreferenceValues<Preferences.Standings>();
  const [season, setSeason] = useState(CURRENT);
  const [showingDetail, setShowingDetail] = useState(true);

  const { data, error, isLoading, revalidate } = useCachedPromise(
    (value: string) => getStandings(value === CURRENT ? undefined : Number(value)),
    [season],
    { keepPreviousData: true },
  );
  const table = data?.table ?? [];
  const isCurrent = season === CURRENT;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail && table.length > 0}
      searchBarPlaceholder="Search clubs"
      selectedItemId={table.some((s) => s.club.id === favorite) ? favorite : undefined}
      searchBarAccessory={
        <List.Dropdown tooltip="Season" value={season} onChange={setSeason}>
          <List.Dropdown.Item title="Current Season" value={CURRENT} />
          <List.Dropdown.Section title="Past Seasons">
            {(data?.seasons ?? []).slice(1).map((s) => (
              <List.Dropdown.Item key={s.year} title={s.name} value={String(s.year)} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.Section title={data ? `Süper Lig ${data.season.name}` : undefined}>
        {table.map((standing) => {
          const isFavorite = standing.club.id === favorite;

          return (
            <List.Item
              key={standing.club.id}
              id={standing.club.id}
              icon={standing.club.logo}
              title={`${standing.rank}. ${standing.club.name}`}
              accessories={[
                ...(isFavorite
                  ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite club" }]
                  : []),
                ...(standing.zone
                  ? [
                      {
                        icon: { source: Icon.CircleFilled, tintColor: standing.zone.color },
                        tooltip: standing.zone.label,
                      },
                    ]
                  : []),
                ...(showingDetail
                  ? []
                  : [
                      { text: `${standing.won}-${standing.drawn}-${standing.lost}`, tooltip: "Won-Drawn-Lost" },
                      { text: signed(standing.goalDifference), tooltip: "Goal difference" },
                    ]),
                {
                  tag: { value: String(standing.points), color: Color.PrimaryText },
                  tooltip: `${standing.played} played`,
                },
              ]}
              detail={<StandingDetail standing={standing} />}
              actions={
                <ActionPanel>
                  {isCurrent && (
                    <Action.Push title="Show Squad" icon={Icon.TwoPeople} target={<Squad club={standing.club} />} />
                  )}
                  {isCurrent && (
                    <Action
                      title="Show Fixtures"
                      icon={Icon.Calendar}
                      onAction={() => openCommand("fixtures", standing.club.id)}
                    />
                  )}
                  <Action.OpenInBrowser title="Open Club Page" url={clubUrl(standing.club)} />
                  <Action
                    title={showingDetail ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
                    onAction={() => setShowingDetail((v) => !v)}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {error && !isLoading ? (
        <LoadErrorView title="Couldn't Load the Table" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.List}
          title={isLoading ? "Loading the table…" : "No table yet"}
          description={isLoading ? undefined : "The season hasn't started."}
        />
      )}
    </List>
  );
}
