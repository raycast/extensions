import { CommandDefinition } from "../types";
import { clearFilterHistoryCommand } from "./filter/clearFilterHistory";
import { filterLinesExcludeCommand } from "./filter/filterLinesExclude";
import { filterLinesIncludeCommand } from "./filter/filterLinesInclude";

export { clearFilterHistoryCommand, filterLinesExcludeCommand, filterLinesIncludeCommand };

export const FILTER_COMMANDS: CommandDefinition[] = [
  filterLinesIncludeCommand,
  filterLinesExcludeCommand,
  clearFilterHistoryCommand,
];
