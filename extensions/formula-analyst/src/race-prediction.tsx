import { Color, Icon, List } from "@raycast/api";
import { useState } from "react";
import { Call, Prediction, useCalls } from "./api";
import { positionChart, raceChart, scorecardChart } from "./charts";
import { useRace } from "./races";
import { positionIcon, teamColor } from "./teams";

const percent = (share: number) => `${Math.round(share * 100)}%`;

const SCORECARD = "scorecard";

export default function Command() {
  const { race, season, data, isLoading, picker, empty } = useRace<Prediction>("prediction", { startAtNext: true });
  const [selected, setSelected] = useState<string | null>(null);
  const calls = useCalls(race?.year, season, selected === SCORECARD);
  return (
    <List
      isLoading={isLoading || calls.isLoading}
      onSelectionChange={setSelected}
      isShowingDetail={Boolean(data)}
      searchBarPlaceholder="Search drivers"
      searchBarAccessory={picker || undefined}
    >
      {empty}
      {race && data && (
        <List.Section>
          <List.Item id="race" icon={Icon.LineChart} title="Whole Race" detail={<RaceDetail data={data} />} />
          <List.Item
            id={SCORECARD}
            icon={Icon.BullsEye}
            title="Season Scorecard"
            detail={
              <ScorecardDetail
                year={race.year}
                data={data}
                calls={calls.data}
                races={season.length}
                failed={Boolean(calls.error)}
              />
            }
          />
        </List.Section>
      )}
      <List.Section title="Predicted Order">
        {race &&
          data?.order.map((row) => (
            <List.Item
              key={row.driver}
              id={row.driver}
              icon={positionIcon(row.predicted, teamColor(row.team))}
              title={row.name}
              keywords={[row.driver, row.team]}
              accessories={row.finished === null ? [] : [finish(row.predicted, row.finished, data)]}
              detail={<PredictionDetail race={`${race.event} ${race.year}`} row={row} data={data} />}
            />
          ))}
      </List.Section>
    </List>
  );
}

/** Orange when the prediction missed by more than the model's average error. */
function finish(predicted: number, finished: number, data: Prediction) {
  const close = Math.abs(predicted - finished) <= data.model_error.model.position_error;
  return {
    text: { value: `P${finished}`, color: close ? Color.SecondaryText : Color.Orange },
    tooltip: close ? "Finished" : "Finished, further off than the model's average error",
  };
}

function RaceDetail({ data }: { data: Prediction }) {
  const usual = data.model_error.model.position_error;
  const misses = data.order.flatMap((row) => (row.finished === null ? [] : [Math.abs(row.predicted - row.finished)]));
  const raced = misses.length > 0;
  const average = misses.reduce((sum, miss) => sum + miss, 0) / misses.length;
  const chart = raceChart(
    data.order.map((row) => ({
      driver: row.driver,
      color: teamColor(row.team),
      from: raced ? row.predicted : row.qualified,
      to: raced ? row.finished : row.predicted,
    })),
    raced ? ["Predicted", "Finished"] : ["Qualified", "Predicted"],
    usual,
  );
  const summary = raced
    ? `Off by **${average.toFixed(1)} places** on average; ${usual} is usual. Color marks the bigger misses.`
    : `Give or take ${usual} places. Color marks the bigger moves.`;
  return <List.Item.Detail markdown={`${summary}\n\n${chart}`} />;
}

function outcome({ raced, finished }: Call): string {
  if (!raced) return "Not run";
  return finished === null ? "Didn't start" : `P${finished}`;
}

function ScorecardDetail(props: { year: number; data: Prediction; calls?: Call[]; races: number; failed: boolean }) {
  const { year, data, calls, races, failed } = props;
  const { model, qualifying_order: grid } = data.model_error;
  if (!calls) {
    return <List.Item.Detail isLoading={!failed} markdown={failed ? "Couldn't load this season's races." : ""} />;
  }
  const run = calls.filter((call) => call.raced);
  const won = run.filter((call) => call.finished === 1);
  return (
    <List.Item.Detail
      markdown={[
        `**${won.length} of ${run.length}** winners called in ${year}. Across the backtest it calls ${percent(model.winner)}; picking the pole-sitter gets ${percent(grid.winner)}.`,
        ...(calls.length < races ? ["", `Couldn't load ${races - calls.length} of ${races} races.`] : []),
        "",
        scorecardChart(calls),
        "",
        "| Race | Predicted winner | Finished |",
        "| --- | --- | --- |",
        ...calls.map((call) => `| ${call.event} | ${call.name} | ${outcome(call)} |`),
      ].join("\n")}
    />
  );
}

function PredictionDetail(props: { race: string; row: Prediction["order"][number]; data: Prediction }) {
  const { row, data } = props;
  const { model, qualifying_order: grid, method } = data.model_error;
  const record = data.season_record;
  const { Label, Separator } = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      markdown={`## ${row.name}\n\nPredicted to finish **P${row.predicted}** in the ${props.race}, give or take ${model.position_error} places.\n\n${positionChart(row, data.order.length, model.position_error, teamColor(row.team))}`}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Team" text={row.team} />
          <Separator />
          <Label title="Model's Record This Season" text={record ? `${record.races} races` : "No races yet"} />
          {record && (
            <>
              <Label
                title="Winners Called"
                text={`${record.winners_called} of ${record.races} (pole won ${record.winners_from_pole})`}
              />
              <Label title="Podium Places Called" text={`${record.podium_places_called} of ${3 * record.races}`} />
              <Label
                title="Average Places Off"
                text={`${record.average_places_off} (qualifying order ${record.qualifying_order_places_off})`}
              />
            </>
          )}
          <Separator />
          <Label
            title="Measured Error"
            text={`${model.position_error} places (qualifying order ${grid.position_error})`}
          />
          <Label title="Winner Called" text={`${percent(model.winner)} (pole wins ${percent(grid.winner)})`} />
          <Label title="Method" text={method} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
