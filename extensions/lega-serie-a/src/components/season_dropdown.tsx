import { Grid, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { competitionIds, getSeasons } from "../api";
import { Season } from "../types";

// The competition's seasons, newest first. The command owns the request, so it can show its loading and error state.
export const useSeasons = (competitionId: string = competitionIds.serieA) =>
  usePromise(getSeasons, [competitionId]);

export default function SeasonDropdown(props: {
  type?: string;
  seasons: Season[] | undefined;
  selected?: string;
  onSelect: (seasonId: string) => void;
}) {
  const DropdownComponent =
    props.type === "grid" ? Grid.Dropdown : List.Dropdown;

  return (
    <DropdownComponent
      tooltip="Filter by Season"
      value={props.selected}
      onChange={props.onSelect}
    >
      {props.seasons?.map((season) => (
        <DropdownComponent.Item
          key={season.seasonId}
          value={season.seasonId}
          title={season.seasonName}
        />
      ))}
    </DropdownComponent>
  );
}
