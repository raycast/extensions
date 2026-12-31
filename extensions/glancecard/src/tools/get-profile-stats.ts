import { withAccessToken } from "@raycast/utils";
import { github, loginOrViewer } from "../lib/github";
import { freshCard, profileStats } from "../lib/stats";

type Input = {
  /** A GitHub login, such as "gfazioli". Leave it empty for the signed-in user's own profile. */
  login?: string;
};

/**
 * The numbers on a GitHub profile's glancecard: followers, stars across public repositories,
 * contributions and commits in the last year, pull requests and issues, the most starred
 * repositories, languages, and the star history (stars in the last 30 days and the last year).
 */
async function tool(input: Input) {
  const login = await loginOrViewer(input.login, "own profile");
  return profileStats(await freshCard({ kind: "profile", login }));
}

export default withAccessToken(github)(tool);
