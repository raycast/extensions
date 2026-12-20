import { launchCommand, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

const TITLES: Record<string, string> = {
  "my-teams": "My Teams",
  "find-teams": "Find Teams",
  scoreboard: "Scoreboard",
  "fantasy-leagues": "Fantasy Leagues",
  "add-fantasy-league": "Add Fantasy League",
};

/**
 * Returns an action handler that opens another command of this extension.
 * launchCommand throws when the target command is disabled, so failures are reported:
 * with a toast from command views, and with a HUD from the menu bar and widgets, which have no toast area.
 */
export function openCommand(name: string, feedback: "toast" | "hud" = "toast") {
  return async () => {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated });
    } catch (e) {
      const title = `Couldn't open ${TITLES[name] ?? name}. Check that it's enabled in Raycast Settings.`;
      if (feedback === "hud") await showHUD(title);
      else await showFailureToast(e, { title });
    }
  };
}
