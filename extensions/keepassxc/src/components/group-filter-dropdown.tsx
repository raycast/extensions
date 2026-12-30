import { Icon, List } from "@raycast/api";

import type { Filter } from "../entries/search-query";

interface GroupFilterDropdownProps {
  /** The databases, with their unique group names */
  databases: { name: string; path: string; groupPaths: string[] }[];
  /** The function to be called when the selected filter changes */
  onFilterChange: (filter: Filter) => void;
}

/**
 * Dropdown filtering the entries by database and group
 *
 * With a single database, it lists its groups. With several, it lists each
 * database followed by its groups
 */
function GroupFilterDropdown({ databases, onFilterChange }: GroupFilterDropdownProps) {
  const hasSeveralDatabases = databases.length > 1;
  return (
    <List.Dropdown
      tooltip={hasSeveralDatabases ? "Filter by Database or Group" : "Filter by Group"}
      defaultValue={""}
      onChange={(newValue) => {
        // the value of each item is its filter in JSON, as values must be strings
        onFilterChange(newValue ? JSON.parse(newValue) : { path: "", group: "" });
      }}
    >
      <List.Dropdown.Item title="All" key="-1" value="" />
      {databases.map(({ name, path, groupPaths }) => (
        <List.Dropdown.Section key={path} title={hasSeveralDatabases ? name : "Group"}>
          {hasSeveralDatabases && (
            <List.Dropdown.Item
              title={`All of ${name}`}
              value={JSON.stringify({ path, group: "" })}
              icon={Icon.HardDrive}
            />
          )}
          {groupPaths.map((group) => (
            <List.Dropdown.Item key={group} title={group} value={JSON.stringify({ path, group })} icon={Icon.Folder} />
          ))}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );
}

export { GroupFilterDropdown };
