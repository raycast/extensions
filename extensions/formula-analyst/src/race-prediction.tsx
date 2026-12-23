import { List } from "@raycast/api";
import { Prediction } from "./api";
import { useRace } from "./races";

const percent = (share: number) => `${Math.round(share * 100)}%`;

export default function Command() {
  const { race, data, isLoading, picker, empty } = useRace<Prediction>("prediction", { startAtNext: true });
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data)}
      searchBarPlaceholder="Search drivers"
      searchBarAccessory={picker || undefined}
    >
      {empty}
      {race &&
        data?.order.map((row) => (
          <List.Item
            key={row.driver}
            title={`${row.predicted}. ${row.name}`}
            keywords={[row.driver, row.team]}
            detail={<PredictionDetail race={`${race.event} ${race.year}`} row={row} data={data} />}
          />
        ))}
    </List>
  );
}

function PredictionDetail(props: { race: string; row: Prediction["order"][number]; data: Prediction }) {
  const { row, data } = props;
  const { model, qualifying_order: grid, method } = data.model_error;
  const record = data.season_record;
  const { Label, Separator } = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      markdown={`## ${row.name}\n\nPredicted to finish **P${row.predicted}** in the ${props.race}, give or take ${model.position_error} places.`}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Team" text={row.team} />
          <Label title="Qualified" text={row.qualified === null ? "No time" : `P${row.qualified}`} />
          <Label title="Finished" text={row.finished === null ? "No result" : `P${row.finished}`} />
          <Separator />
          <Label title="Model's Record This Season" text={record ? `${record.races} races` : "No races yet"} />
          {record && (
            <>
              <Label title="Winners Called" text={`${record.winners_called} of ${record.races}`} />
              <Label title="Winners From Pole" text={`${record.winners_from_pole} of ${record.races}`} />
              <Label title="Podium Places Called" text={`${record.podium_places_called} of ${3 * record.races}`} />
              <Label title="Average Places Off" text={String(record.average_places_off)} />
              <Label title="Using Qualifying Order" text={String(record.qualifying_order_places_off)} />
            </>
          )}
          <Separator />
          <Label title="Measured Error" text={`${model.position_error} places`} />
          <Label title="Using Qualifying Order" text={`${grid.position_error} places`} />
          <Label title="Winner Called" text={`${percent(model.winner)} (pole wins ${percent(grid.winner)})`} />
          <Label title="Method" text={method} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
