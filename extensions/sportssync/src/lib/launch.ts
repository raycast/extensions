import { launchCommand, LaunchProps, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { LeagueDef } from "./leagues";

type LaunchContext = LaunchProps["launchContext"];

/** Context for "fantasy-leagues" that opens one saved league, at my matchup's player scores or at the league overview. */
export interface FantasyLaunchContext {
  leagueKey: string;
  view: "matchup" | "league";
}

/** Context for "my-teams" that opens one game's box score. */
export interface GameLaunchContext {
  leagueKey: string;
  eventId: string;
}

/** Context for the scores and schedule commands that picks a league, using that command's dropdown value. */
export interface ScoresLaunchContext {
  league: string;
}

const TITLES: Record<string, string> = {
  "my-teams": "My Teams",
  "find-teams": "Find Teams",
  "fantasy-leagues": "Fantasy Leagues",
  "add-fantasy-league": "Add Fantasy League",
  "football-scores-and-schedule": "Football Scores and Schedule",
  "basketball-scores-and-schedule": "Basketball Scores and Schedule",
  "mlb-scores-and-schedule": "MLB Scores and Schedule",
  "nhl-scores-and-schedule": "NHL Scores and Schedule",
  "soccer-scores-and-schedule": "Soccer Scores and Schedule",
};

const SCORES_COMMANDS: Record<string, string> = {
  football: "football-scores-and-schedule",
  basketball: "basketball-scores-and-schedule",
  baseball: "mlb-scores-and-schedule",
  hockey: "nhl-scores-and-schedule",
  soccer: "soccer-scores-and-schedule",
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
  return openCommand("my-teams", "hud", { ...context });
}

/** The soccer command's dropdown uses upper case for these leagues. */
const SOCCER_VALUES: Record<string, string> = {
  "eng.1": "ENG.1",
  "esp.1": "ESP.1",
  "ger.1": "GER.1",
  "ita.1": "ITA.1",
};

/** Opens the scores and schedule command that covers a league, with that league selected. */
export function openScores(league: LeagueDef) {
  const context: ScoresLaunchContext = { league: SOCCER_VALUES[league.league] ?? league.league };
  return openCommand(SCORES_COMMANDS[league.sport] ?? "football-scores-and-schedule", "hud", { ...context });
}
