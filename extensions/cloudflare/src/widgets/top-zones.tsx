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
import { formatBytes } from '../insights-utils';
import type Service from '../service';
import { getSiteUrl } from '../utils';
import {
  formatCompactNumber,
  loadZoneDayAnalytics,
  useCloudflareWidgetData,
  widgetEmptyState,
} from '../widget-utils';

type Metric = Preferences.Widgets.TopZones['metric'];

const METRICS: Record<
  Metric,
  { icon: Icon; color: Color; format: (value: number) => string; unit: string }
> = {
  requests: {
    icon: Icon.Globe,
    color: Color.Orange,
    format: (value) => `${formatCompactNumber(value)} req`,
    unit: 'requests',
  },
  uniqueVisitors: {
    icon: Icon.TwoPeople,
    color: Color.Blue,
    format: (value) => `${formatCompactNumber(value)} visitors`,
    unit: 'visitors',
  },
  bandwidth: {
    icon: Icon.Download,
    color: Color.Green,
    format: formatBytes,
    unit: 'bandwidth',
  },
  threats: {
    icon: Icon.Shield,
    color: Color.Red,
    format: (value) => `${formatCompactNumber(value)} threats`,
    unit: 'threats',
  },
};

async function loadTopZones(service: Service, metric: Metric) {
  return (await loadZoneDayAnalytics(service))
    .map(({ context, analytics }) => ({
      id: context.zone.id,
      name: context.zone.name,
      url: getSiteUrl(context.accountId, context.zone.name),
      value: analytics[metric],
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 12);
}

export default function TopZones() {
  const { metric = 'requests' } =
    getPreferenceValues<Preferences.Widgets.TopZones>();
  const state = useCloudflareWidgetData(loadTopZones, [metric]);
  const { icon, color, format, unit } = METRICS[metric];
  const viewAnalytics = (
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
  );
  const configure = (
    <Action
      title="Choose Metric"
      icon={Icon.Gear}
      onAction={openCommandPreferences}
    />
  );

  return (
    <Widget.List
      isLoading={state.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {state.isSignedOut && state.signInAction}
          {viewAnalytics}
          {configure}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        {...widgetEmptyState(state, {
          title: 'No zones found',
          subtitle: 'Connect a zone to Cloudflare to see its traffic',
        })}
      />
      {(state.value ?? []).map((zone) => (
        <Widget.List.Item
          key={zone.id}
          id={zone.id}
          icon={{
            value: { source: icon, tintColor: color },
            tooltip: `Ranked by ${unit}`,
          }}
          title={zone.name}
          accessories={[
            { text: format(zone.value), tooltip: `${unit}, last 24 hours` },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open on Cloudflare" url={zone.url} />
              {viewAnalytics}
              {configure}
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
