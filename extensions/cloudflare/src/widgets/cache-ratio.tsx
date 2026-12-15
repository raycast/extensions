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
import type Service from '../service';
import { getSiteUrl } from '../utils';
import {
  formatCompactNumber,
  loadZoneDayAnalytics,
  parseZoneNames,
  useCloudflareWidgetData,
  widgetEmptyState,
} from '../widget-utils';

function ratioColor(ratio: number): Color {
  if (ratio >= 0.7) return Color.Green;
  if (ratio >= 0.4) return Color.Orange;
  return Color.Red;
}

async function loadCacheRatios(service: Service, zoneNames: string) {
  return (await loadZoneDayAnalytics(service, parseZoneNames(zoneNames)))
    .filter(({ analytics }) => analytics.requests > 0)
    .sort((a, b) => b.analytics.requests - a.analytics.requests)
    .slice(0, 12)
    .map(({ context, analytics }) => ({
      id: context.zone.id,
      name: context.zone.name,
      url: `${getSiteUrl(context.accountId, context.zone.name)}/caching`,
      requests: analytics.requests,
      cachedRequests: analytics.cachedRequests,
    }));
}

export default function CacheRatio() {
  const zoneNames =
    getPreferenceValues<Preferences.Widgets.CacheRatio>().zones?.trim() ?? '';
  const state = useCloudflareWidgetData(loadCacheRatios, [zoneNames]);
  const purgeCache = (
    <Action
      title="Purge Cache"
      icon={Icon.Trash}
      onAction={() =>
        launchCommand({ name: 'purge-cache', type: LaunchType.UserInitiated })
      }
    />
  );
  const configure = (
    <Action
      title="Choose Zones"
      icon={Icon.Gear}
      onAction={openCommandPreferences}
    />
  );

  return (
    <Widget.Gauges
      isLoading={state.isLoading}
      actions={
        <ActionPanel>
          {state.isSignedOut && state.signInAction}
          {purgeCache}
          {configure}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        {...widgetEmptyState(state, {
          title: 'No traffic yet',
          subtitle: zoneNames
            ? `No active zone with traffic matches ${zoneNames}`
            : 'Zones with requests in the last 24 hours appear here',
        })}
      />
      {(state.value ?? []).map((zone) => {
        const ratio = zone.cachedRequests / zone.requests;
        return (
          <Widget.Gauges.Item
            key={zone.id}
            id={zone.id}
            // With an icon the ring shows the reading and the zone beside it,
            // so the card says what the percentage is.
            icon={{ source: Icon.Bolt, tintColor: ratioColor(ratio) }}
            title={`Cache hit ratio of ${zone.name}`}
            value={`${Math.round(ratio * 100)}% cached`}
            subtitle={zone.name}
            tooltip={`${formatCompactNumber(zone.cachedRequests)} of ${formatCompactNumber(zone.requests)} requests in the last 24 hours`}
            fraction={ratio}
            color={ratioColor(ratio)}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open on Cloudflare"
                  url={zone.url}
                />
                {purgeCache}
                {configure}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
