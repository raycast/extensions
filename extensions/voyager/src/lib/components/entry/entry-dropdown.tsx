import { Icon } from "@raycast/api";
import type { EntryDropdownProps } from "./types";
import { useEntryListComponents } from "./entry-list";

const viewOptions = [
  { label: "List", value: "list", icon: Icon.AppWindowList },
  { label: "Grid", value: "grid", icon: Icon.AppWindowGrid3x3 },
] as const;

/** Toggles the view (List/Grid). No sort control: ordering is owned by the same-order-as-Voyager contract. */
export const EntryDropdown = ({ view, onViewChange }: EntryDropdownProps) => {
  const { dropdown: Dropdown } = useEntryListComponents();
  return (
    <Dropdown
      tooltip="View"
      value={view}
      onChange={(value) => {
        if (value === "list" || value === "grid") onViewChange(value);
      }}
    >
      {viewOptions.map((option) => (
        <Dropdown.Item key={option.value} title={option.label} icon={option.icon} value={option.value} />
      ))}
    </Dropdown>
  );
};
