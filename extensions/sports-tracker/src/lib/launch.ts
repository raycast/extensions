import { launchCommand, LaunchProps, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

type LaunchContext = LaunchProps["launchContext"];

/** Context for "fantasy-leagues" that opens the player scores of one saved league. */
export interface MatchupLaunchContext {
  leagueKey: string;
}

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
export function openCommand(name: string, feedback: "toast" | "hud" = "toast", context?: LaunchContext) {
  return async () => {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated, context });
    } catch (e) {
      const title = `Couldn't open ${TITLES[name] ?? name}. Check that it's enabled in Raycast Settings.`;
      if (feedback === "hud") await showHUD(title);
      else await showFailureToast(e, { title });
    }
  };
}

/** Opens the player-by-player scores of my matchup in a saved league. */
export function openMatchup(leagueKey: string) {
  const context: MatchupLaunchContext = { leagueKey };
  return openCommand("fantasy-leagues", "hud", { ...context });
}
