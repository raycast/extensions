import { AxiosError } from 'axios';

import api from './api';
import type { Site, Team } from './interfaces';

/** Deploy Status shows this many sites: three rows fill one column of the `rows` layout on the narrowest card. */
export const DEPLOY_STATUS_SITES = 3;

export function parseSiteFilter(text: string | undefined): string[] {
  return (text ?? '')
    .split(/[\s,]+/)
    .map((key) => key.trim().toLowerCase())
    .filter(Boolean);
}

const newestFirst = (a: Site, b: Site) =>
  Date.parse(b.updated_at) - Date.parse(a.updated_at);

export function pickTeam(
  teams: Team[],
  slug: string | undefined,
): Team | undefined {
  const key = slug?.trim().toLowerCase();
  if (key) return teams.find((team) => team.slug.toLowerCase() === key);
  return [...teams].sort((a, b) => a.name.localeCompare(b.name))[0];
}

const SITE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A site by its exact name or ID, case-insensitive. */
async function findSite(key: string): Promise<Site | undefined> {
  if (SITE_ID.test(key)) {
    try {
      return await api.getSite(key);
    } catch (e) {
      if ((e as AxiosError).response?.status === 404) return undefined;
      throw e;
    }
  }
  const { data } = await api.getSites(key);
  return data.find((site) => site.name.toLowerCase() === key);
}

/** The sites a filter names, else the user's favorites, else the most recently updated; newest first. */
export async function loadSites(
  filter: string[],
): Promise<{ sites: Site[]; missing: string[] }> {
  if (filter.length === 0) {
    const [{ data: recent }, user] = await Promise.all([
      api.getSites(''),
      api.getUser(),
    ]);
    const favorites = recent.filter((site) =>
      user.favorite_sites.includes(site.id),
    );
    const sites = favorites.length > 0 ? favorites : recent;
    return {
      sites: sites.sort(newestFirst).slice(0, DEPLOY_STATUS_SITES),
      missing: [],
    };
  }
  const found = await Promise.all(filter.map(findSite));
  const unique = new Map(
    found.flatMap((site) => (site ? [[site.id, site] as const] : [])),
  );
  return {
    sites: [...unique.values()].sort(newestFirst).slice(0, DEPLOY_STATUS_SITES),
    missing: filter.filter((_, i) => !found[i]),
  };
}

export async function loadSite(text: string): Promise<Site | null> {
  const key = parseSiteFilter(text)[0];
  if (!key) return null;
  return (await findSite(key)) ?? null;
}
