import { EntryDropdown } from "./entry-dropdown";
import { EntryRowActionPanel } from "./entry-actions";
import { EntryRow } from "./entry-row";
import { EntryListRoot } from "./entry-list";

type EntryListComponent = typeof EntryListRoot & {
  Row: typeof EntryRow;
  RowActionPanel: typeof EntryRowActionPanel;
  Dropdown: typeof EntryDropdown;
};

const EntryList: EntryListComponent = Object.assign(EntryListRoot, {
  Row: EntryRow,
  RowActionPanel: EntryRowActionPanel,
  Dropdown: EntryDropdown,
});

export { EntryList };
export type { EntryRowData, EntrySection, EntryViewMode } from "./types";
