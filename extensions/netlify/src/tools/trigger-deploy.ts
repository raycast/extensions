import { Tool } from '@raycast/api';

import api from '../utils/api';

type Input = {
  /** The Netlify site ID to deploy. If you only know the site name, get the ID from the get-sites tool. */
  siteId: string;
  /** Whether to clear the build cache before building. Only set this when the user asks to clear the cache. */
  clearCache?: boolean;
  /** The Git branch to build. Leave empty to build the site's production branch. */
  branch?: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({
  siteId,
  clearCache,
  branch,
}) => {
  const site = await api.getSite(siteId).catch(() => undefined);
  const name = site?.name ?? siteId;
  return {
    message: clearCache
      ? `Clear the build cache and deploy ${name}?`
      : `Start a new deploy of ${name}?`,
    info: [
      { name: 'Site', value: name },
      { name: 'Team', value: site?.account_name },
      { name: 'Branch', value: branch || 'Production branch' },
      { name: 'Clear cache', value: clearCache ? 'Yes' : 'No' },
    ],
  };
};

export default async function ({ siteId, clearCache, branch }: Input) {
  return api.triggerBuild(siteId, { clearCache, branch });
}
