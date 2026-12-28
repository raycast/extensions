import { Color, Icon, List } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import { useState } from "react";
import { Index, Title, useAnswer } from "./api";
import { Problem } from "./problem";
import { teamColor } from "./teams";

type Contender = Title["contenders"][number];

export default function Command() {
  const index = useAnswer<Index>("index.json");
  const [chosen, setChosen] = useState<string>();
  const years = index.data?.seasons.map(({ year }) => String(year)) ?? [];
  const season =
    index.data?.seasons.find(({ year }) => String(year) === chosen) ??
    index.data?.seasons.find(({ title }) => title) ??
    index.data?.seasons[0];
  const { data, error, isLoading, revalidate } = useAnswer<Title>(season?.title ? `${season.year}/title.json` : null);
  const loading = index.isLoading || isLoading;
  const retry = () => {
    index.revalidate();
    if (season?.title) revalidate();
  };
  return (
    <List
      isLoading={loading}
      isShowingDetail={Boolean(data)}
      searchBarPlaceholder="Search contenders"
      searchBarAccessory={
        season && (
          <List.Dropdown tooltip="Season" value={String(season.year)} onChange={setChosen}>
            {years.map((year) => (
              <List.Dropdown.Item key={year} value={year} title={year} />
            ))}
          </List.Dropdown>
        )
      }
    >
      {!loading && !data && (
        <Problem
          error={index.data ? error : index.error}
          description="Title chances start once the season's first race is run."
          onRetry={retry}
        />
      )}
      {data?.contenders.map((row) => (
        <List.Item
          key={row.driver}
          icon={contenderIcon(row)}
          title={row.name}
          keywords={[row.driver, row.team]}
          accessories={[
            {
              text: row.chance_percent === null ? row.status : `${row.chance_percent}%`,
            },
          ]}
          detail={<ContenderDetail row={row} data={data} />}
        />
      ))}
    </List>
  );
}

function contenderIcon(row: Contender) {
  if (row.status === "Champion") return { source: Icon.Trophy, tintColor: Color.Yellow };
  if (row.chance_percent === null) return { source: Icon.CircleFilled, tintColor: teamColor(row.team) };
  return getProgressIcon(row.chance_percent / 100, teamColor(row.team));
}

const points = (count: number) => `${count} ${count === 1 ? "point" : "points"}`;

function needs(row: Contender, data: Title): string {
  if (row.status === "Champion") return `Champion, settled in round ${row.clinch_round ?? data.after_round}.`;
  if (row.status === "Leader") {
    return row.clinch_round === null
      ? "Leads the championship."
      : `Leads the championship and can settle it in round ${row.clinch_round} at the earliest.`;
  }
  const outscore = `Must outscore the leader by ${points(row.must_outscore_leader_by ?? 0)} over the rest of the season.`;
  return row.champion_by_winning_everything
    ? `${outscore} Winning everything left is enough.`
    : `${outscore} Even after winning everything left, needs the leader to score no more than ${points(row.leader_may_score_up_to ?? 0)}.`;
}

function ContenderDetail({ row, data }: { row: Contender; data: Title }) {
  const { Label, Separator } = List.Item.Detail.Metadata;
  const error = data.model_error;
  const chance = row.chance_percent === null ? "" : `**${row.chance_percent}%** chance of the title.\n\n`;
  const early =
    !data.decided && row.chance_percent === null
      ? "\n\nChances start after ten races, as fewer give too little to replay."
      : "";
  return (
    <List.Item.Detail
      markdown={`## ${row.name}\n\n${chance}${needs(row, data)}${early}`}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Team" text={row.team} />
          <Label title="Points" text={String(row.points)} />
          <Label title="After" text={`Round ${data.after_round}, ${data.event}`} />
          <Label title="Still to Come" text={`${data.races_left} races, ${points(data.points_left)}`} />
          <Separator />
          <Label title="Favorite's Average Chance" text={`${(error.favorite_average_chance * 100).toFixed(1)}%`} />
          <Label title="Favorite Won the Title" text={`${(error.favorite_won_title * 100).toFixed(1)}%`} />
          <Label title="Method" text={error.method} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
