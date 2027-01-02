import { Action, ActionPanel, Icon } from "@raycast/api";
import type { ProjectSort, ProjectSortDirection, ProjectSortField } from "../lib/project-search.js";

type SortSubmenuProps = {
  sort: ProjectSort;
  onChange: (next: ProjectSort) => void;
};

const FIELD_OPTIONS: ReadonlyArray<{ field: ProjectSortField; title: string }> = [
  { field: "date", title: "Date" },
  { field: "name", title: "Name" },
];

const DIRECTION_OPTIONS: ReadonlyArray<{ direction: ProjectSortDirection; title: string }> = [
  { direction: "desc", title: "Descending" },
  { direction: "asc", title: "Ascending" },
];

export function SortSubmenu({ sort, onChange }: SortSubmenuProps) {
  return (
    <ActionPanel.Submenu title="Sort by" icon={Icon.ArrowUp}>
      <ActionPanel.Section>
        {FIELD_OPTIONS.map(({ field, title }) => (
          <Action
            key={field}
            title={title}
            icon={sort.field === field ? Icon.Check : undefined}
            onAction={() => onChange({ ...sort, field })}
          />
        ))}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {DIRECTION_OPTIONS.map(({ direction, title }) => (
          <Action
            key={direction}
            title={title}
            icon={sort.direction === direction ? Icon.Check : undefined}
            onAction={() => onChange({ ...sort, direction })}
          />
        ))}
      </ActionPanel.Section>
    </ActionPanel.Submenu>
  );
}
