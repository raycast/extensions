import { List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getClubs } from "../api";
import { ANY_CLUB } from "../lib/match";

/** Narrows a list to one club's items. */
export function ClubDropdown({ value, onChange }: { value: string; onChange: (clubId: string) => void }) {
  const { data: clubs = [], isLoading } = useCachedPromise(getClubs, [], { keepPreviousData: true });

  return (
    <List.Dropdown tooltip="Club" value={value} onChange={onChange} isLoading={isLoading}>
      <List.Dropdown.Item title="All Clubs" value={ANY_CLUB} />
      <List.Dropdown.Section>
        {clubs.map((club) => (
          <List.Dropdown.Item key={club.id} title={club.name} value={club.id} icon={club.logo} />
        ))}
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}
