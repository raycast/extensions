import { Grid, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { competitionIds, getSeasons } from "../api";

// Lists the competition's seasons, newest first. The dropdown reports the newest one on its own once they load, so a
// command can start with no season and fetch once it has one.
export default function SeasonDropdown(props: {
  type?: string;
  competitionId?: string;
  selected?: string;
  onSelect: (seasonId: string) => void;
}) {
  const { data: seasons } = usePromise(getSeasons, [
    props.competitionId ?? competitionIds.serieA,
  ]);

  const DropdownComponent =
    props.type === "grid" ? Grid.Dropdown : List.Dropdown;

  return (
    <DropdownComponent
      tooltip="Filter by Season"
      value={props.selected}
      onChange={props.onSelect}
    >
      {seasons?.map((season) => (
        <DropdownComponent.Item
          key={season.seasonId}
          value={season.seasonId}
          title={season.seasonName}
        />
      ))}
    </DropdownComponent>
  );
}
