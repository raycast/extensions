import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Widget,
  getPreferenceValues,
} from '@raycast/api';
import { getDeployUrl } from '../utils/helpers';
import { getStatusIcon } from '../utils/icons';
import { openSite } from '../utils/launch';
import { deployRow } from '../utils/widgets';
import {
  CardActions,
  OpenSearchSites,
  cardMessage,
  staleAccessory,
} from './card-actions';
import { loadLatestDeploys } from './load';
import { useCard } from './use-card';
import { OpenOnNetlify } from '../components/actions';

export default function DeployStatus() {
  const { sites = '' } =
    getPreferenceValues<Preferences.Widgets.DeployStatus>();
  const {
    data: loaded,
    error,
    stale,
    isLoading,
    revalidate,
  } = useCard(loadLatestDeploys, [sites]);
  const now = Date.now();

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <CardActions
          error={error}
          onReload={revalidate}
          open={<OpenSearchSites />}
        />
      }
    >
      {loaded?.deploys.map(({ site, deploy }) => {
        const row = deployRow(site, deploy, now);
        return (
          <Widget.List.Item
            key={row.siteId}
            id={row.siteId}
            icon={{
              value: deploy
                ? getStatusIcon(deploy)
                : { source: Icon.Circle, tintColor: Color.SecondaryText },
              tooltip: row.tooltip,
            }}
            title={row.title}
            accessories={[
              ...(row.locked
                ? [{ icon: Icon.Lock, tooltip: 'Publishing locked' }]
                : []),
              ...(row.age ? [{ text: row.age, tooltip: row.tooltip }] : []),
              ...(stale ? [staleAccessory] : []),
            ]}
            actions={
              <ActionPanel>
                <Action
                  title={
                    !deploy
                      ? 'Open Deploys'
                      : row.phase === 'failed'
                        ? 'Open Failed Deploy'
                        : 'Open Deploy'
                  }
                  icon={Icon.Rocket}
                  onAction={() =>
                    openSite(
                      deploy
                        ? {
                            siteId: site.id,
                            view: 'deploy',
                            deployId: deploy.id,
                          }
                        : { siteId: site.id, view: 'deploys' },
                    )
                  }
                />
                <Action.OpenInBrowser
                  title="Open Live Site"
                  icon={Icon.Globe}
                  url={site.ssl_url}
                />
                {deploy && (
                  <OpenOnNetlify
                    title="Open in Netlify"
                    url={getDeployUrl(site.name, deploy.id)}
                  />
                )}
                <Action.CopyToClipboard
                  title="Copy URL"
                  content={site.ssl_url}
                />
                <Action
                  title="Trigger Deploy"
                  icon={Icon.Hammer}
                  onAction={() =>
                    openSite({ siteId: site.id, action: 'trigger-deploy' })
                  }
                />
              </ActionPanel>
            }
          />
        );
      })}
      <Widget.EmptyState
        {...cardMessage(
          error,
          'Deploys',
          loaded?.missing.length
            ? {
                title: 'No Matching Sites',
                subtitle: 'Check the Sites preference.',
              }
            : { title: 'No Sites Yet', subtitle: 'Create a site on Netlify.' },
        )}
      />
    </Widget.List>
  );
}
