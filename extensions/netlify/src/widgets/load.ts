import api from '../utils/api';
import { Deploy, Site } from '../utils/interfaces';
import { loadSite, loadSites, parseSiteFilter, pickTeam } from '../utils/sites';

export type SiteDeploy = { site: Site; deploy?: Deploy };

export async function loadLatestDeploys(
  filterText: string,
): Promise<{ deploys: SiteDeploy[]; missing: string[] }> {
  const { sites, missing } = await loadSites(parseSiteFilter(filterText));
  const deploys: SiteDeploy[] = await Promise.all(
    sites.map(async (site) => {
      const { data } = await api.getDeploys(site.id, 1, 1);
      return { site, deploy: data[0] };
    }),
  );
  return { deploys, missing };
}

export async function loadSiteDeploys(siteName: string, perPage: number) {
  const site = await loadSite(siteName);
  if (!site) return null;
  const { data: deploys, hasMore } = await api.getDeploys(site.id, 1, perPage);
  return { site, deploys, hasMore };
}

export async function loadBuildStatus(teamSlug: string) {
  const team = pickTeam(await api.getTeams(), teamSlug);
  if (!team) return null;
  return { team, status: await api.getBuildStatus(team.id) };
}
