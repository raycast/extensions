export const MACHINE_LIST_SEARCH_PLACEHOLDER = "Search machines…";
export const MACHINE_LIST_SEARCH_EMPTY_TITLE = "No Machines";
export const MACHINE_LIST_SEARCH_EMPTY_DESCRIPTION = "Try another search.";
/** Short status line for the loading empty state (list title / VoiceOver). */
export const MACHINE_LIST_LOADING_TITLE = "Loading";

export const MACHINE_LIST_LOADING_DESCRIPTION = "May take a moment.";

export const MACHINE_LIST_EMPTY_TITLE = "No machines";
export const MACHINE_LIST_EMPTY_ALL_REGIONS_DESCRIPTION =
  "Create a new machine to get started.";
export const MACHINE_LIST_EMPTY_REGION_DESCRIPTION =
  "Create a new machine in this region.";

import { CREATE_MACHINE_ACTION_TITLE } from "@/modules/machine/lib/shared/constants";

export const MACHINE_LIST_CREATE_ACTION_TITLE = CREATE_MACHINE_ACTION_TITLE;
export const MACHINE_LIST_OPEN_DESKTOP_ACTION_TITLE = "Open Desktop";
export const MACHINE_LIST_OPEN_CONSOLE_ACTION_TITLE = "Open in Console";
export const MACHINE_LIST_OPEN_TERMINAL_ACTION_TITLE = "Open in Terminal";
export const MACHINE_LIST_COPY_URL_ACTION_TITLE = "Copy URL";
export const MACHINE_LIST_COPY_NAME_ACTION_TITLE = "Copy Name";
export const MACHINE_LIST_ACCESS_SECTION_TITLE = "Access";
export const MACHINE_LIST_COMMANDS_SECTION_TITLE = "Commands";
export const MACHINE_LIST_MANAGE_SECTION_TITLE = "Manage Machine";
export const MACHINE_LIST_REFRESH_ACTION_TITLE = "Refresh";

/** List accessory tooltips for org machine visibility (`machine.shared`). */
export const MACHINE_LIST_ORG_VISIBILITY_TOOLTIP = {
  shared: "Shared with org",
  private: "Private to you",
} as const;
