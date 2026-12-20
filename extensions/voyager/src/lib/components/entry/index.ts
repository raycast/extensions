import { EntryDropdown } from "./entry-dropdown";
import { BrowseEntryRow } from "./entry-actions";
import { EntryRow } from "./entry-row";
import { EntryListRoot } from "./entry-list";

type EntryListComponent = typeof EntryListRoot & {
  Row: typeof EntryRow;
  BrowseRow: typeof BrowseEntryRow;
  Dropdown: typeof EntryDropdown;
};

const EntryList: EntryListComponent = Object.assign(EntryListRoot, {
  Row: EntryRow,
  BrowseRow: BrowseEntryRow,
  Dropdown: EntryDropdown,
});

export { EntryList };
export type { EntryRowData, EntrySection, EntryViewMode } from "./types";
