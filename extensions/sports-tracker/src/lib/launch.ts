import { launchCommand, LaunchProps, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

type LaunchContext = LaunchProps["launchContext"];

/** Context for "fantasy-leagues" that opens one saved league, at my matchup's player scores or at the league overview. */
export interface FantasyLaunchContext {
  leagueKey: string;
  view: "matchup" | "league";
}

/** Context for "scoreboard" that opens one game's box score. */
export interface GameLaunchContext {
  leagueKey: string;
  eventId: string;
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

/** Opens a saved fantasy league from a widget or the menu bar. */
export function openFantasy(leagueKey: string, view: FantasyLaunchContext["view"]) {
  const context: FantasyLaunchContext = { leagueKey, view };
  return openCommand("fantasy-leagues", "hud", { ...context });
}

/** Opens a game's box score from a widget or the menu bar. */
export function openGame(leagueKey: string, eventId: string) {
  const context: GameLaunchContext = { leagueKey, eventId };
  return openCommand("scoreboard", "hud", { ...context });
}
