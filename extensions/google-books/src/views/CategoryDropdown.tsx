import { Grid, List } from "@raycast/api";
import { VolumeItem } from "../types/google-books.dt";

export function CategoryDropdown({
  Dropdown,
  categorizedItems,
  totalCount,
  value,
  onChange,
}: {
  Dropdown: typeof List.Dropdown | typeof Grid.Dropdown;
  categorizedItems: Record<string, VolumeItem[]>;
  totalCount: number;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Dropdown tooltip="Category" value={value} onChange={onChange}>
      <Dropdown.Item title={`All (${totalCount})`} value="" />
      {Object.keys(categorizedItems)
        .sort((a, b) => a.localeCompare(b))
        .map((category) => (
          <Dropdown.Item key={category} title={`${category} (${categorizedItems[category].length})`} value={category} />
        ))}
    </Dropdown>
  );
}
