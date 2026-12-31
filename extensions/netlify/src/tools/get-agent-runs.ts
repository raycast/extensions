import api from '../utils/api';
import { runSummary, sortRuns } from '../utils/agent-runs';
import { loadSite } from '../utils/sites';

type Input = {
  /** The site's name or ID. */
  site: string;
};

const MAX_RUNS = 10;

/**
 * A site's Agent Runners runs, waiting for the user first: state, age, branch, PR, preview and credits. It never
 * returns the diff or a prompt past its first line. Answering, publishing and opening PRs happen on Netlify.
 */
export default async function ({ site }: Input) {
  const found = await loadSite(site);
  if (!found) throw new Error(`No site is named "${site}"`);
  const runs = sortRuns(await api.getAgentRuns(found.id)).slice(0, MAX_RUNS);
  const summaries = await Promise.all(
    runs.map(async (run) =>
      runSummary(run, await api.getAgentRunSessions(run.id)),
    ),
  );
  return {
    site: found.name,
    siteDashboardUrl: found.admin_url,
    runs: summaries,
  };
}
