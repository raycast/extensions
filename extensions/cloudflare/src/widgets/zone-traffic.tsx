import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openCommandPreferences,
  Widget,
} from '@raycast/api';
import { formatBytes, formatPercentage } from '../insights-utils';
import type Service from '../service';
import type { ZoneAnalytics } from '../service';
import { getSiteUrl } from '../utils';
import {
  collectSettled,
  formatCompactNumber,
  listZoneContexts,
  useCloudflareWidgetData,
  widgetEmptyState,
} from '../widget-utils';

const PERIOD_HOURS = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 } as const;
const PERIOD_TITLES = {
  '24h': 'last 24 hours',
  '7d': 'last 7 days',
  '30d': 'last 30 days',
} as const;
const MAX_COMBINED_ZONES = 20;

type Period = keyof typeof PERIOD_HOURS;

interface Traffic {
  title: string;
  url?: string;
  analytics: ZoneAnalytics;
}

function combineAnalytics(all: ZoneAnalytics[]): ZoneAnalytics {
  const points = new Map<string, ZoneAnalytics['timeseries'][number]>();
  const combined: ZoneAnalytics = {
    since: all[0].since,
    until: all[0].until,
    requests: 0,
    cachedRequests: 0,
    bandwidth: 0,
    cachedBandwidth: 0,
    pageViews: 0,
    uniqueVisitors: 0,
    threats: 0,
    timeseries: [],
  };
  for (const analytics of all) {
    combined.requests += analytics.requests;
    combined.cachedRequests += analytics.cachedRequests;
    combined.bandwidth += analytics.bandwidth;
    combined.cachedBandwidth += analytics.cachedBandwidth;
    combined.pageViews += analytics.pageViews;
    combined.uniqueVisitors += analytics.uniqueVisitors;
    combined.threats += analytics.threats;
    for (const point of analytics.timeseries) {
      const existing = points.get(point.since);
      if (existing) {
        existing.requests += point.requests;
        existing.bandwidth += point.bandwidth;
        existing.uniqueVisitors += point.uniqueVisitors;
        existing.threats += point.threats;
      } else {
        points.set(point.since, { ...point });
      }
    }
  }
  combined.timeseries = [...points.values()].sort(
    (a, b) => new Date(a.since).getTime() - new Date(b.since).getTime(),
  );
  return combined;
}

async function loadTraffic(
  service: Service,
  zoneName: string,
  period: Period,
): Promise<Traffic | null> {
  const contexts = (await listZoneContexts(service)).filter(
    (context) => context.zone.status === 'active',
  );
  const until = new Date();
  const since = new Date(until.getTime() - PERIOD_HOURS[period] * 3600 * 1000);

  if (zoneName) {
    const context = contexts.find(
      (entry) => entry.zone.name.toLowerCase() === zoneName.toLowerCase(),
    );
    if (!context) return null;
    return {
      title: context.zone.name,
      url: getSiteUrl(context.accountId, context.zone.name),
      analytics: await service.getZoneAnalytics(context.zone.id, since, until),
    };
  }

  if (contexts.length === 0) return null;
  const loaded = await collectSettled(
    contexts.slice(0, MAX_COMBINED_ZONES),
    async (context) => ({
      context,
      analytics: await service.getZoneAnalytics(context.zone.id, since, until),
    }),
  );
  if (loaded.length === 0) return null;
  return loaded.length === 1
    ? {
        title: loaded[0].context.zone.name,
        url: getSiteUrl(
          loaded[0].context.accountId,
          loaded[0].context.zone.name,
        ),
        analytics: loaded[0].analytics,
      }
    : {
        title: `${loaded.length} zones`,
        analytics: combineAnalytics(loaded.map((entry) => entry.analytics)),
      };
}

export default function ZoneTraffic() {
  const preferences = getPreferenceValues<Preferences.Widgets.ZoneTraffic>();
  const zoneName = preferences.zone?.trim() ?? '';
  const period: Period =
    preferences.period in PERIOD_HOURS ? preferences.period : '24h';
  const state = useCloudflareWidgetData(loadTraffic, [zoneName, period]);
  const traffic = state.value;
  const analytics = traffic?.analytics;
  const scope = `${traffic?.title ?? ''}, ${PERIOD_TITLES[period]}`;
  const points = (
    key: 'requests' | 'uniqueVisitors' | 'bandwidth' | 'threats',
  ) =>
    (analytics?.timeseries ?? []).map((point) => ({
      time: new Date(point.since),
      value: point[key],
    }));

  const actions = (
    <ActionPanel>
      {state.isSignedOut && state.signInAction}
      <Action
        title="View Zone Analytics"
        icon={Icon.BarChart}
        onAction={() =>
          launchCommand({
            name: 'view-zone-analytics',
            type: LaunchType.UserInitiated,
          })
        }
      />
      {traffic?.url && (
        <Action.OpenInBrowser title="Open on Cloudflare" url={traffic.url} />
      )}
      <Action
        title="Configure Zone and Period"
        icon={Icon.Gear}
        onAction={openCommandPreferences}
      />
    </ActionPanel>
  );

  return (
    <Widget.Charts isLoading={state.isLoading} actions={actions}>
      <Widget.EmptyState
        {...widgetEmptyState(state, {
          title: zoneName ? 'Zone not found' : 'No zones found',
          subtitle: zoneName
            ? `No active zone is named ${zoneName}`
            : 'Connect a zone to Cloudflare to see its traffic',
        })}
      />
      {traffic && analytics && (
        <>
          <Widget.Charts.Item
            id="requests"
            title="Requests"
            color={Color.Orange}
            min={0}
            points={points('requests')}
            accessories={[
              { text: period, tooltip: scope },
              {
                text: formatCompactNumber(analytics.requests),
                tooltip: `${formatPercentage(analytics.cachedRequests, analytics.requests)} cached`,
              },
            ]}
          />
          <Widget.Charts.Item
            id="visitors"
            title="Visitors"
            color={Color.Blue}
            min={0}
            points={points('uniqueVisitors')}
            accessories={[
              { text: period, tooltip: scope },
              { text: formatCompactNumber(analytics.uniqueVisitors) },
            ]}
          />
          <Widget.Charts.Item
            id="bandwidth"
            title="Bandwidth"
            color={Color.Green}
            min={0}
            points={points('bandwidth')}
            accessories={[
              { text: period, tooltip: scope },
              { text: formatBytes(analytics.bandwidth) },
            ]}
          />
          <Widget.Charts.Item
            id="threats"
            title="Threats"
            color={Color.Red}
            min={0}
            points={points('threats')}
            accessories={[
              { text: period, tooltip: scope },
              { text: formatCompactNumber(analytics.threats) },
            ]}
          />
        </>
      )}
    </Widget.Charts>
  );
}
