import { Icon, List } from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { useState } from 'react';

import AgentRunListView from './components/agent-runs';
import api from './utils/api';
import { handleNetworkError } from './utils/helpers';
import { Site } from './utils/interfaces';

/**
 * One site at a time, picked in the search bar and remembered. There's no team-wide endpoint, so covering every
 * site would take a request per site.
 */
export default function Command() {
  const { data, isLoading } = useCachedPromise(
    async () => {
      const [{ data: sites }, user] = await Promise.all([
        api.getSites(''),
        api.getUser(),
      ]);
      const favorites = new Set(user.favorite_sites);
      return {
        favorites: sites.filter((site) => favorites.has(site.id)),
        others: sites.filter((site) => !favorites.has(site.id)),
      };
    },
    [],
    { onError: handleNetworkError },
  );
  const [siteId, setSiteId] = useState('');
  const sites = [...(data?.favorites ?? []), ...(data?.others ?? [])];
  const site = sites.find((s) => s.id === siteId) ?? sites[0];

  const dropdown = (
    <List.Dropdown tooltip="Site" storeValue onChange={setSiteId}>
      <SiteSection title="Favorites" sites={data?.favorites ?? []} />
      <SiteSection title="Sites" sites={data?.others ?? []} />
    </List.Dropdown>
  );
  if (data && sites.length === 0) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Globe}
          title="No Sites"
          description="Agent runs belong to a site. Create one on Netlify first."
        />
      </List>
    );
  }
  return (
    <AgentRunListView
      site={site}
      isLoadingSite={isLoading}
      siteDropdown={dropdown}
      root
    />
  );
}

function SiteSection({ title, sites }: { title: string; sites: Site[] }) {
  if (sites.length === 0) return null;
  return (
    <List.Dropdown.Section title={title}>
      {sites.map((site) => (
        <List.Dropdown.Item key={site.id} title={site.name} value={site.id} />
      ))}
    </List.Dropdown.Section>
  );
}
