import { ContributionWeekInput } from "../helpers/contributions";

import { getGitHubClient } from "./githubClient";

export type ContributionCalendarResult = {
  requestedLogin: string;
  login: string;
  name: string | null;
  url: string;
  totalContributions: number;
  weeks: ContributionWeekInput[];
};

/**
 * Fetch the contribution calendar for either a specific GitHub login or the signed-in viewer.
 */
export async function fetchContributionCalendar(
  login: string,
  signal?: AbortSignal,
): Promise<ContributionCalendarResult> {
  const { github } = getGitHubClient();

  const account = login
    ? (await github.getUserContributions({ login }, undefined, signal)).user
    : (await github.getViewerContributions(undefined, undefined, signal)).viewer;

  if (!account) {
    throw new Error(`GitHub user "${login}" was not found.`);
  }

  const calendar = account.contributionsCollection.contributionCalendar;
  return {
    requestedLogin: login,
    login: account.login,
    name: account.name,
    url: typeof account.url === "string" ? account.url : `https://github.com/${account.login}`,
    totalContributions: calendar.totalContributions,
    weeks: calendar.weeks,
  };
}
