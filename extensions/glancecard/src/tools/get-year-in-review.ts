import { withAccessToken } from "@raycast/utils";
import { github, loginOrViewer } from "../lib/github";
import { freshCard, yearStats } from "../lib/stats";

type Input = {
  /** A GitHub login, such as "gfazioli". Leave it empty for the signed-in user's own year. */
  login?: string;
};

/**
 * The numbers on a GitHub user's year-in-review glancecard: contributions, commits, pull requests,
 * issues, reviews, releases, new repositories, stars earned, active days and the longest streak,
 * the busiest day, month and weekday, month by month, the repositories the commits went to and
 * their languages. From 1 December the running year so far, before it the year just ended.
 */
async function tool(input: Input) {
  const login = await loginOrViewer(input.login, "own year");
  return yearStats(await freshCard({ kind: "year", login }));
}

export default withAccessToken(github)(tool);
