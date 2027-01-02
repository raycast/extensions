import { List } from "@raycast/api";
import type { EspnMatchDayLeague } from "@/types/match-day";

export type LeagueDropDownResult = "all" | string;

export function LeagueDropdown({
  leagues,
  onChange,
}: {
  leagues: EspnMatchDayLeague[];
  onChange: (value: LeagueDropDownResult) => void;
}) {
  return (
    <List.Dropdown tooltip="Select a league" onChange={(value) => onChange(value)}>
      <List.Dropdown.Item key={"all"} title={"All"} value="all" />
      {leagues.map((league) => (
        <List.Dropdown.Item key={league.slug} title={league.name} value={league.slug} />
      ))}
    </List.Dropdown>
  );
}
