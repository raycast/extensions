import api from '../utils/api';
import { APP_URL } from '../utils/constants';
import { pickTeam } from '../utils/sites';
import { minutesGauge } from '../utils/widgets';

type Input = {
  /** The team's slug, from the get-teams tool. Leave empty to get every team's usage. */
  teamSlug?: string;
};

/**
 * Each team's plan, build minutes and monthly credit allowance. It never returns credits used or remaining: the
 * API's counters for those don't match the dashboard.
 */
export default async function ({ teamSlug }: Input) {
  let teams = await api.getTeams();
  if (teamSlug?.trim()) {
    const team = pickTeam(teams, teamSlug);
    if (!team) throw new Error(`No team has the slug "${teamSlug}"`);
    teams = [team];
  }

  const usage = await Promise.all(
    teams.map(async (team) => {
      const status = await api.getBuildStatus(team.id);
      return {
        team: team.name,
        slug: team.slug,
        plan: team.type_name ?? null,
        buildMinutes: status && {
          used: status.minutes.current,
          included: minutesGauge(status)?.included ?? null,
          periodStart: status.minutes.period_start_date || null,
          periodEnd: status.minutes.period_end_date || null,
        },
        credits: {
          monthlyAllowance:
            team.plan_credits ?? team.capabilities?.credits?.included ?? null,
          periodStart: team.current_usage_period_start ?? null,
          periodEnd: team.next_usage_period_start ?? null,
          autoRechargeEnabled: team.auto_topup_enabled ?? null,
        },
        teamUrl: `${APP_URL}/teams/${team.slug}`,
      };
    }),
  );
  return usage;
}
