import { LaunchType, launchCommand, open, showHUD } from "@raycast/api";
import { getErrorMessage } from "./utils/errors";
import { WidgetFeed } from "./widgetFeeds";

/** How Raycast's rejection starts when the command is off in its settings. */
const COMMAND_DISABLED = "No enabled command";

/**
 * Open the feed's Browse command. `launchCommand` rejects when the user has
 * turned that command off, so fall back to the feed's page on publico.pt and
 * say why. The HUD is allowed here because this runs inside a widget action.
 */
export async function openBrowseCommand(feed: WidgetFeed): Promise<void> {
  try {
    await launchCommand({
      name: feed.browseCommand,
      type: LaunchType.UserInitiated,
    });
  } catch (error) {
    const isDisabled = getErrorMessage(error)?.includes(COMMAND_DISABLED);
    await open(feed.webUrl);
    await showHUD(
      isDisabled
        ? `Browse ${feed.label} is turned off in Raycast, so this opened publico.pt`
        : `Couldn't open Browse ${feed.label}, so this opened publico.pt`,
    );
  }
}
