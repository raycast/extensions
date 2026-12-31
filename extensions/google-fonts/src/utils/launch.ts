import { launchCommand, LaunchType } from "@raycast/api";
import { getLogger } from "./logger";
import { showFailure } from "./toast";

const log = getLogger("Launch");

/** Opens Search Fonts, optionally with a query. Awaited, and a failure is shown with Copy Error. */
export async function openSearchFonts(query?: string): Promise<void> {
  try {
    await launchCommand({ name: "search-fonts", type: LaunchType.UserInitiated, fallbackText: query });
  } catch (error) {
    log.error("Couldn't open Search Fonts", error);
    await showFailure("Couldn't open Search Fonts", error);
  }
}
