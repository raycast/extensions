import { getPreferenceValues } from "@raycast/api";

/**
 * ESPN's ID for the favorite team. ESPN reuses IDs across leagues, but dropdown values must be unique, so a repeated ID
 * carries its league in package.json ("nba-1"). The first use of each ID stays bare so teams saved before that still work.
 */
export function getFavoriteTeam(): string {
  return getPreferenceValues<Preferences>().team.replace(/^[a-z]+-/, "");
}
