import { captureException, launchCommand, LaunchType } from "@raycast/api";
import { type AdvancedSearchLaunchContext } from "../features/advanced-search-launch-context";

/** The Advanced Search command name in package.json. */
const ADVANCED_SEARCH_COMMAND_NAME = "advanced-search";

/** Launches Advanced Search with the launch context. Returns whether it launched. */
export async function openAdvancedSearch(launchContext: AdvancedSearchLaunchContext): Promise<boolean> {
  try {
    await launchCommand({ name: ADVANCED_SEARCH_COMMAND_NAME, type: LaunchType.UserInitiated, context: launchContext });
  } catch (error) {
    captureException(error);
    return false;
  }
  return true;
}
