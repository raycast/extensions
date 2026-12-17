import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Widget,
  getPreferenceValues,
} from '@raycast/api';
import { clipWords, shortAge } from '../utils/format';
import { openSite } from '../utils/launch';
import { deployFinishedAt, readyPreviews } from '../utils/widgets';
import {
  CardActions,
  OpenSearchSites,
  SITE_NOT_FOUND,
  cardMessage,
  staleAccessory,
} from './card-actions';
import { loadSiteDeploys } from './load';
import { useCard } from './use-card';

export default function ReadyPreviews() {
  const { site: siteName } =
    getPreferenceValues<Preferences.Widgets.ReadyPreviews>();
  const {
    data: loaded,
    error,
    stale,
    isLoading,
    revalidate,
  } = useCard(loadSiteDeploys, [siteName, 50]);
  const now = Date.now();

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <CardActions
          error={error}
          onReload={revalidate}
          open={
            loaded ? (
              <Action
                title="Open Deploys"
                icon={Icon.Rocket}
                onAction={() =>
                  openSite({ siteId: loaded.site.id, view: 'deploys' })
                }
              />
            ) : (
              <OpenSearchSites />
            )
          }
        />
      }
    >
      {loaded &&
        readyPreviews(loaded.deploys).map((deploy) => {
          const finishedAt = deployFinishedAt(deploy);
          const age = shortAge(finishedAt ?? deploy.created_at, now);
          const when = age === 'now' ? 'just now' : `${age} ago`;
          return (
            <Widget.List.Item
              key={deploy.id}
              id={deploy.id}
              icon={{
                value: { source: Icon.CheckCircle, tintColor: Color.Green },
                tooltip: [`#${deploy.review_id}`, deploy.branch, deploy.title]
                  .filter(Boolean)
                  .join(' · '),
              }}
              title={clipWords(
                deploy.title || `#${deploy.review_id}`,
                stale ? 14 : 17,
              )}
              accessories={[
                {
                  text: age,
                  tooltip: finishedAt ? `Ready ${when}` : `Started ${when}`,
                },
                ...(stale ? [staleAccessory] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Deploy"
                    icon={Icon.Rocket}
                    onAction={() =>
                      openSite({
                        siteId: loaded.site.id,
                        view: 'deploy',
                        deployId: deploy.id,
                      })
                    }
                  />
                  <Action.OpenInBrowser
                    title="Open Preview"
                    icon={Icon.Globe}
                    url={deploy.deploy_ssl_url}
                  />
                  {deploy.review_url && (
                    <Action.OpenInBrowser
                      title="Open Pull Request"
                      icon={Icon.CodeBlock}
                      url={deploy.review_url}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Preview URL"
                    content={deploy.deploy_ssl_url}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      <Widget.EmptyState
        {...cardMessage(
          error,
          'Previews',
          loaded
            ? {
                title: 'No Ready Previews',
                subtitle: 'No PR previews are ready.',
              }
            : SITE_NOT_FOUND,
        )}
      />
    </Widget.List>
  );
}
