import { getPreferenceValues } from "@raycast/api";
import { HttpError } from "../lib/http";
import { metricName, skillName } from "../lib/skills";
import { getPlayer, getWeeklyGains, PlayerGains, playerProfileUrl, weeklySummary } from "../lib/wom";

type Input = {
  /**
   * The player's RuneScape username. Leave it empty when the user asks about their own account ("my stats", "my
   * Slayer level"); their username from the extension's settings is used then.
   */
  username?: string;
};

export default async function tool(input: Input) {
  const username = (input.username || getPreferenceValues<Preferences>().defaultUsername || "").trim();
  if (!username) {
    throw new Error(
      "No username given, and the user hasn't set their own username in the Scapecast extension's settings.",
    );
  }

  const player = await getPlayer(username).catch((error) => {
    if (error instanceof HttpError && error.status === 404) {
      throw new Error(
        `"${username}" isn't tracked on Wise Old Man. The user can start tracking them from the Look up Player command.`,
      );
    }
    throw error;
  });
  const data = player.latestSnapshot?.data;
  if (!data) throw new Error(`Wise Old Man has no stats for "${username}" yet.`);

  let gains: PlayerGains | undefined;
  let gainsError: string | undefined;
  try {
    gains = await getWeeklyGains(username);
  } catch (error) {
    gainsError = `Couldn't load this week's gains from Wise Old Man: ${error instanceof Error ? error.message : error}`;
  }
  const week = weeklySummary(gains);
  const rankOrNull = (rank: number) => (rank > 0 ? rank : null);

  return {
    name: player.displayName,
    accountType: player.type,
    build: player.build,
    status: player.status,
    combatLevel: player.combatLevel,
    totalLevel: data.skills.overall.level,
    totalXp: data.skills.overall.experience,
    overallRank: rankOrNull(data.skills.overall.rank),
    efficientHoursPlayed: Math.round(player.ehp),
    efficientHoursBossed: Math.round(player.ehb),
    efficientHoursToMax: Math.max(0, Math.ceil(player.ttm)),
    skills: Object.fromEntries(
      Object.values(data.skills)
        .filter((s) => s.metric !== "overall")
        .map((s) => [skillName(s.metric), { level: s.level, xp: Math.max(0, s.experience), rank: rankOrNull(s.rank) }]),
    ),
    bossKillCounts: Object.fromEntries(
      Object.values(data.bosses)
        .filter((b) => b.kills > 0)
        .map((b) => [metricName(b.metric), { kills: b.kills, rank: rankOrNull(b.rank) }]),
    ),
    activities: Object.fromEntries(
      Object.values(data.activities)
        .filter((a) => a.score > 0)
        .map((a) => [metricName(a.metric), { score: a.score, rank: rankOrNull(a.rank) }]),
    ),
    gainedThisWeek: gains
      ? {
          xp: week.xp,
          levels: week.levels,
          xpBySkill: Object.fromEntries(week.topSkills.map((s) => [skillName(s.metric), s.experience.gained])),
          bossKills: Object.fromEntries(
            Object.values(gains.bosses)
              .filter((b) => b.kills.gained > 0)
              .map((b) => [metricName(b.metric), b.kills.gained]),
          ),
        }
      : gainsError,
    lastUpdated: player.updatedAt,
    profileUrl: playerProfileUrl(player.username),
  };
}
