import { LaunchType, launchCommand } from '@raycast/api';

const SITE_VIEW_NAMES = [
  'deploys',
  'env',
  'hooks',
  'branches',
  'agent-runs',
] as const;
const SITE_ACTIONS = ['trigger-deploy', 'rollback'] as const;
export type SiteView = (typeof SITE_VIEW_NAMES)[number];
export type SiteAction = (typeof SITE_ACTIONS)[number];

export type SiteLaunch =
  | { siteId: string; view: SiteView }
  | { siteId: string; view: 'deploy'; deployId: string }
  | { siteId: string; action: SiteAction };

const nonEmpty = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;
const oneOf = <T extends string>(
  values: readonly T[],
  value: unknown,
): value is T => values.includes(value as T);

export function parseSiteLaunch(raw: unknown): SiteLaunch | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { siteId, view, deployId, action } = raw as Record<string, unknown>;
  if (!nonEmpty(siteId)) return undefined;
  if (action !== undefined) {
    return view === undefined && oneOf(SITE_ACTIONS, action)
      ? { siteId, action }
      : undefined;
  }
  if (view === undefined) return { siteId, view: 'deploys' };
  if (view === 'deploy') {
    return nonEmpty(deployId) ? { siteId, view, deployId } : undefined;
  }
  if (oneOf(SITE_VIEW_NAMES, view)) return { siteId, view };
  return undefined;
}

export function parseTeamLaunch(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { teamSlug } = raw as Record<string, unknown>;
  return nonEmpty(teamSlug) ? teamSlug : undefined;
}

/**
 * Widgets can't push views or confirm, so a card opens Search Sites on the exact view, or on a write that it
 * confirms there. Without a launch it opens the search.
 */
export function openSite(launch?: SiteLaunch) {
  return launchCommand({
    name: 'search-sites',
    type: LaunchType.UserInitiated,
    context: launch,
  });
}

export function openBuildStatus(teamSlug?: string) {
  return launchCommand({
    name: 'build-status',
    type: LaunchType.UserInitiated,
    context: teamSlug ? { teamSlug } : undefined,
  });
}
