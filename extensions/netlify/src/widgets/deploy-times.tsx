import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Widget,
  getPreferenceValues,
} from '@raycast/api';
import { formatDuration } from '../utils/format';
import { openSite } from '../utils/launch';
import {
  DEPLOY_TIME_RANGES,
  DeployTimeRange,
  deployTimeSeries,
} from '../utils/widgets';
import {
  CardActions,
  OpenSearchSites,
  SITE_NOT_FOUND,
  cardMessage,
  staleAccessory,
} from './card-actions';
import { loadSiteDeploys } from './load';
import { useCard } from './use-card';

export default function DeployTimes() {
  const { site: siteName, range = '7d' } =
    getPreferenceValues<Preferences.Widgets.DeployTimes>();
  const days = DEPLOY_TIME_RANGES[range as DeployTimeRange] ?? 7;
  const {
    data: loaded,
    error,
    stale,
    isLoading,
    revalidate,
  } = useCard(loadSiteDeploys, [siteName, 100]);
  const now = Date.now();
  const series = loaded
    ? deployTimeSeries(loaded.deploys, days, { now, hasMore: loaded.hasMore })
    : null;
  const showDeploys = loaded && (
    <Action
      title="Open Deploys"
      icon={Icon.Rocket}
      onAction={() => openSite({ siteId: loaded.site.id, view: 'deploys' })}
    />
  );

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <CardActions
          error={error}
          onReload={revalidate}
          open={
            series?.median != null ? null : showDeploys || <OpenSearchSites />
          }
        />
      }
    >
      {loaded && series && series.median !== null && (
        <Widget.Charts.Item
          id={loaded.site.id}
          title={loaded.site.name}
          color={Color.Blue}
          points={series.points}
          start={series.start}
          end={now}
          min={0}
          referenceLine={series.median}
          accessories={[
            {
              text: `median ${formatDuration(series.median)}`,
              tooltip: `${series.points.length} builds ${series.span}`,
            },
            ...(stale ? [staleAccessory] : []),
          ]}
          actions={<ActionPanel>{showDeploys}</ActionPanel>}
        />
      )}
      <Widget.EmptyState
        {...cardMessage(
          error,
          'Builds',
          series
            ? {
                title: 'No Finished Builds',
                subtitle: `${series.span[0].toUpperCase()}${series.span.slice(1)}.`,
              }
            : SITE_NOT_FOUND,
        )}
      />
    </Widget.Charts>
  );
}
