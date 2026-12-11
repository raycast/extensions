import { Action, ActionPanel, Color, getPreferenceValues, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { apiFetch, fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { getDashboardListUrl, getDashboardUrl } from "../format";
import { MonitorItem, ResponseTimesResponse } from "../interface";
import { getErrorMessage } from "../utils";
import { ActionOpenCommand, ActionRefresh, useRefreshWhileVisible, useTeamId } from "../widget-actions";
import { bucketSamples, formatResponseTime, pickMonitors } from "../widget-data";

// A full-width card shows four charts at once
const MONITOR_LIMIT = 4;
// A point every 15 minutes over the last 24 hours
const BUCKETS = 96;
const DAY = 24 * 60 * 60 * 1000;

async function loadCharts(preference: string | undefined, teamId: string) {
  const monitors = pickMonitors(
    await fetchAllPages<MonitorItem>(endpoints.monitors, teamId),
    preference,
    MONITOR_LIMIT,
  );
  const end = Date.now();
  const start = end - DAY;

  return Promise.all(
    monitors.map(async (monitor) => {
      const result = await apiFetch<ResponseTimesResponse>(`${endpoints.monitors}/${monitor.id}/response-times`, {
        teamId,
      });
      // Each region is checked separately, so chart the one with the most samples
      const region = [...result.data.attributes.regions].sort(
        (a, b) => b.response_times.length - a.response_times.length,
      )[0];
      const samples = (region?.response_times ?? []).map((sample) => ({ at: sample.at, value: sample.response_time }));
      const values = samples.map((sample) => sample.value).filter(Number.isFinite);

      return {
        monitor,
        start,
        end,
        // Charted in milliseconds
        points: bucketSamples(samples, start, end, BUCKETS).map((point) => ({
          time: point.time,
          value: point.value === null ? null : point.value * 1000,
        })),
        average: values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined,
      };
    }),
  );
}

export default function ResponseTimeWidget() {
  const teamId = useTeamId();
  const { monitors: preference } = getPreferenceValues<Preferences.Widgets.ResponseTime>();
  const {
    data: charts,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(
    loadCharts,
    [preference, teamId],
    // Widgets can't show toasts while they load, so the error goes on the card.
    // Previous data isn't kept when the team changes, so the card never shows another team's content.
    { onError: () => {} },
  );

  useRefreshWhileVisible(revalidate, 600);

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <ActionOpenCommand title="Open Monitors" name="monitors" />
          <Action.OpenInBrowser
            title="Open in Better Stack"
            icon="command-icon.png"
            url={getDashboardListUrl("monitors")}
          />
          <ActionRefresh onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error && !charts ? (
        <Widget.EmptyState title="Couldn't Load Response Times" subtitle={getErrorMessage(error)} />
      ) : (
        <Widget.EmptyState
          title="No Monitors to Chart"
          subtitle={
            preference?.trim()
              ? "Check the monitor names in the widget's settings"
              : "Add a monitor to see its response time"
          }
        />
      )}

      {(charts ?? []).map(({ monitor, points, start, end, average }) => {
        const isDown = monitor.attributes.status === "down";

        return (
          <Widget.Charts.Item
            key={monitor.id}
            id={monitor.id}
            title={monitor.attributes.pronounceable_name || monitor.attributes.url || `Monitor ${monitor.id}`}
            points={points}
            start={start}
            end={end}
            min={0}
            color={isDown ? Color.Red : Color.Green}
            accessories={[
              ...(isDown ? [{ text: { value: "Down", color: Color.Red } }] : []),
              ...(average === undefined
                ? []
                : [{ text: formatResponseTime(average), tooltip: "Average over the last 24 hours" }]),
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open in Better Stack"
                  icon="command-icon.png"
                  url={getDashboardUrl("monitors", monitor.id, monitor.attributes.team_id)}
                />
                {monitor.attributes.url && /^https?:\/\//i.test(monitor.attributes.url) && (
                  <Action.OpenInBrowser title="Open URL in Browser" url={monitor.attributes.url} />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Charts>
  );
}
