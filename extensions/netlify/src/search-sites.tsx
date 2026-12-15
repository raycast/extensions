import {
  ActionPanel,
  Color,
  Icon,
  List,
  Action,
  Keyboard,
  LaunchProps,
} from '@raycast/api';
import { getFavicon, useCachedPromise, usePromise } from '@raycast/utils';
import { ReactElement, useEffect, useRef, useState } from 'react';

import api from './utils/api';
import { formatDate } from './utils/format';
import { displayUrl, handleNetworkError } from './utils/helpers';
import { useTeams } from './utils/hooks';
import { getFramework, getGitProviderIcon } from './utils/icons';
import { Site } from './utils/interfaces';
import { rollBack, triggerDeploy } from './utils/site-actions';
import {
  SiteAction,
  SiteLaunch,
  SiteView,
  parseSiteLaunch,
} from './utils/launch';

import { OpenOnNetlify, OpenRepo } from './components/actions';
import AgentRunListView from './components/agent-runs';
import BranchListView from './components/branches';
import BuildHooksView from './components/build-hooks';
import DeployListView from './components/deploys';
import { LoadErrorView } from './components/load-error';
import TeamDropdown from './components/team-dropdown';
import EnvListView from './components/envs';

export default function Command({
  launchContext,
}: LaunchProps<{ launchContext?: Record<string, unknown> }>) {
  const launch = parseSiteLaunch(launchContext);
  return launch ? <SiteLaunchView launch={launch} /> : <SearchSites />;
}

function SiteLaunchView({ launch }: { launch: SiteLaunch }) {
  const {
    data: site,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise((id: string) => api.getSite(id), [launch.siteId], {
    onError: () => {},
  });
  if (!site) {
    return (
      <List isLoading={isLoading}>
        {error && (
          <LoadErrorView error={error} what="Site" onRetry={revalidate} />
        )}
      </List>
    );
  }
  if ('action' in launch) {
    return <SiteActionView site={site} action={launch.action} />;
  }
  switch (launch.view) {
    case 'deploy':
      return <DeployListView site={site} selectedId={launch.deployId} root />;
    default:
      return SITE_VIEWS[launch.view].render(site, true);
  }
}

const SITE_VIEWS: Record<
  SiteView,
  {
    title: string;
    icon: Icon;
    render: (site: Site, root?: boolean) => ReactElement;
  }
> = {
  deploys: {
    title: 'Show Deploys',
    icon: Icon.Rocket,
    render: (site, root) => <DeployListView site={site} root={root} />,
  },
  env: {
    title: 'Show Environment Variables',
    icon: Icon.MagnifyingGlass,
    render: (site, root) => (
      <EnvListView
        accountId={site.account_id}
        siteId={site.id}
        siteName={site.name}
        root={root}
      />
    ),
  },
  branches: {
    title: 'Show Deployed Branches',
    icon: Icon.Tree,
    render: (site, root) => <BranchListView site={site} root={root} />,
  },
  hooks: {
    title: 'Show Build Hooks',
    icon: Icon.Link,
    render: (site, root) => (
      <BuildHooksView siteId={site.id} siteName={site.name} root={root} />
    ),
  },
  'agent-runs': {
    title: 'Show Agent Runs',
    icon: Icon.Stars,
    render: (site, root) => <AgentRunListView site={site} root={root} />,
  },
};

function SiteActionView({ site, action }: { site: Site; action: SiteAction }) {
  const [done, setDone] = useState(false);
  const actionLaunched = useRef(false);
  useEffect(() => {
    if (actionLaunched.current) return;
    actionLaunched.current = true;
    const run =
      action === 'rollback'
        ? rollBack(site)
        : triggerDeploy(site, { confirm: true });
    run.finally(() => setDone(true));
  }, []);
  return <DeployListView key={String(done)} site={site} root />;
}

function SearchSites() {
  const [query, setQuery] = useState<string>('');

  const { isLoadingTeams, teams, teamSlug, setTeamSlug } = useTeams({
    scoped: false,
  });

  const {
    data: sites = [],
    isLoading: isLoadingSites,
    error,
    pagination,
    revalidate: revalidateSites,
  } = useCachedPromise(
    (query: string, team: string) =>
      async ({ page }) =>
        await api.getSites(query, team, page + 1),
    [query, teamSlug],
    { onError: () => {} },
  );

  const { data: favorites = [], mutate: mutateFavorites } =
    usePromise(async () => {
      const user = await api.getUser();
      return user.favorite_sites;
    }, []);

  async function toggleFavorite(siteId: string) {
    const ids = favorites.includes(siteId)
      ? favorites.filter((id) => id !== siteId)
      : favorites.concat(siteId);

    try {
      await mutateFavorites(api.saveFavorites(ids), {
        optimisticUpdate() {
          return ids;
        },
      });
    } catch (e) {
      handleNetworkError(e);
    }
  }

  const teamDropdown = (
    <TeamDropdown teamSlug={teamSlug} setTeamSlug={setTeamSlug} teams={teams} />
  );

  return (
    <List
      isLoading={isLoadingTeams || isLoadingSites}
      isShowingDetail
      onSearchTextChange={setQuery}
      searchText={query}
      searchBarAccessory={teams.length > 1 ? teamDropdown : undefined}
      searchBarPlaceholder="Search by site name..."
      throttle
      pagination={pagination}
    >
      {error && (
        <LoadErrorView error={error} what="Sites" onRetry={revalidateSites} />
      )}
      <List.Section title="Search results">
        {sites.map((site) => (
          <List.Item
            key={site.id}
            icon={getFavicon(site.ssl_url, { fallback: Icon.Link })}
            title={site.name}
            keywords={[site.account_name]}
            accessories={
              [
                favorites.includes(site.id) && {
                  icon: { source: Icon.Star, tintColor: Color.Yellow },
                  tooltip: 'Favorite (⌘F)',
                },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
              ].filter(Boolean) as any[]
            }
            detail={<SiteMetadata site={site} />}
            actions={
              <SiteActions
                favorites={favorites}
                site={site}
                toggleFavorite={toggleFavorite}
                onPublishedDeployChange={revalidateSites}
              />
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

const SiteMetadata = ({ site }: { site: Site }) => {
  const framework = getFramework(site.published_deploy?.framework);
  const gitProvider = getGitProviderIcon(site.build_settings.provider);
  const publishedAt = site.published_deploy?.published_at;
  return (
    <List.Item.Detail
      markdown={`![${site.name}](${site.screenshot_url})`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Link
            title="URL"
            target={site.ssl_url}
            text={displayUrl(site.ssl_url)}
          />
          <List.Item.Detail.Metadata.Label
            title="Team"
            text={site.account_name}
          />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="Repository"
            icon={{
              source: gitProvider?.source || '',
              tintColor: gitProvider?.tintColor,
            }}
            text={site.build_settings.repo_path || 'Not linked'}
          />
          <List.Item.Detail.Metadata.Separator />
          {framework.slug !== 'unknown' && (
            <>
              <List.Item.Detail.Metadata.Label
                title="Framework"
                icon={{
                  source: framework.source,
                  tintColor: framework.tintColor,
                }}
                text={framework.name}
              />
              <List.Item.Detail.Metadata.Separator />
            </>
          )}
          <List.Item.Detail.Metadata.Label
            title="Last published"
            text={publishedAt ? formatDate(publishedAt) : 'Never'}
          />
        </List.Item.Detail.Metadata>
      }
    />
  );
};

const SiteActions = ({
  favorites,
  site,
  toggleFavorite,
  onPublishedDeployChange,
}: {
  favorites: string[];
  site: Site;
  toggleFavorite: (siteId: string) => void;
  onPublishedDeployChange: () => void;
}) => (
  <ActionPanel>
    <ActionPanel.Section>
      {Object.entries(SITE_VIEWS).map(([view, { title, icon, render }]) => (
        <Action.Push
          key={view}
          icon={icon}
          title={title}
          target={render(site)}
        />
      ))}
    </ActionPanel.Section>
    <ActionPanel.Section>
      <Action
        icon={Icon.Hammer}
        shortcut={{ key: 'd', modifiers: ['cmd', 'shift'] }}
        title="Trigger Deploy"
        onAction={() => triggerDeploy(site)}
      />
      <Action
        icon={Icon.ArrowClockwise}
        shortcut={{ key: 'd', modifiers: ['cmd', 'opt'] }}
        title="Clear Cache and Deploy"
        onAction={() => triggerDeploy(site, { clearCache: true })}
      />
      {site.published_deploy && (
        <Action
          icon={Icon.ArrowCounterClockwise}
          shortcut={{ key: 'r', modifiers: ['cmd', 'shift'] }}
          style={Action.Style.Destructive}
          title="Roll Back to Previous Deploy"
          onAction={async () => {
            if (await rollBack(site)) onPublishedDeployChange();
          }}
        />
      )}
    </ActionPanel.Section>
    <ActionPanel.Section>
      <OpenOnNetlify
        url={site.admin_url}
        shortcut={Keyboard.Shortcut.Common.New}
      />
      {site.build_settings.repo_url && (
        <OpenRepo url={site.build_settings.repo_url} />
      )}
      <Action.OpenInBrowser
        icon={Icon.Globe}
        shortcut={{ key: 'u', modifiers: ['cmd'] }}
        title="Open Production URL"
        url={site.ssl_url}
      />
    </ActionPanel.Section>
    <ActionPanel.Section>
      <Action
        icon={favorites.includes(site.id) ? Icon.StarDisabled : Icon.Star}
        shortcut={{ key: 'f', modifiers: ['cmd'] }}
        title={favorites.includes(site.id) ? 'Remove Favorite' : 'Add Favorite'}
        onAction={() => toggleFavorite(site.id)}
      />
      <Action.CopyToClipboard
        content={site.id}
        shortcut={Keyboard.Shortcut.Common.Pin}
        title="Copy Site ID"
      />
    </ActionPanel.Section>
  </ActionPanel>
);
