import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { channels, type Channel } from "./catalog";
import { BirdError } from "./client";
import { metricValue } from "./metrics";
import { authorizeBird, SignInRequiredError } from "./oauth";
import { loadWidgetMetrics, WidgetAccessError } from "./widget-data";

export function MetricsWidget({ channel }: { channel: Channel }) {
  const { period = "7", display = "trends" } = getPreferenceValues<
    | Preferences.Widgets.EmailMetrics
    | Preferences.Widgets.SmsMetrics
    | Preferences.Widgets.WhatsappMetrics
    | Preferences.Widgets.AmbMetrics
  >();
  const hasSavedKey = Boolean(getPreferenceValues<Preferences>().api_key?.trim());
  const connecting = useRef(false);
  const { data, isLoading, error, revalidate } = usePromise(loadWidgetMetrics, [channel, period, display], {
    // Background widgets report failures on the card; they cannot show toasts.
    onError: (error) => console.error("Bird metrics:", error.message),
  });
  useEffect(() => {
    const timer = setInterval(() => {
      void revalidate();
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  const title = channels.find((item) => item.id === channel)!.title;
  const shortTitle = channel === "amb" ? "Apple" : title;
  const periodTitle = period === "1" ? "today" : `${period}d`;
  const needsConnection =
    error instanceof SignInRequiredError || (error instanceof BirdError && error.authenticationRefused);
  const accessError = error instanceof WidgetAccessError ? error : undefined;
  const current = error ? undefined : data;
  const context = current
    ? `${current.workspace.name}\n${current.window.from} to ${current.window.to} (${current.window.timezone})\n${current.asOf ? `Data as of ${current.asOf.toLocaleString()}` : "Data freshness unavailable"}`
    : "";
  const connectAction = hasSavedKey ? (
    <Action title="Open Access Key Settings" icon={Icon.Key} onAction={openExtensionPreferences} />
  ) : (
    <Action
      title={needsConnection ? "Connect Bird" : "Reconnect Bird"}
      icon={Icon.Person}
      onAction={async () => {
        if (connecting.current) return;
        connecting.current = true;
        try {
          await authorizeBird(undefined, true, { interactive: true });
          await revalidate();
        } catch (connectError) {
          await showFailureToast(connectError, {
            title: "Could Not Connect Bird",
          });
        } finally {
          connecting.current = false;
        }
      }}
    />
  );
  const refreshAction = <Action title="Refresh Metrics" icon={Icon.ArrowClockwise} onAction={revalidate} />;
  const actions = (
    <ActionPanel>
      {current ? (
        <>
          <Action.OpenInBrowser
            title={`Open ${title} Metrics`}
            url={`https://bird.com/dashboard/w/${encodeURIComponent(current.workspace.id)}/${channel === "amb" ? "apple-messages" : channel}/metrics`}
          />
          <Action
            title={`Search ${title} Messages`}
            icon={Icon.Envelope}
            onAction={async () => {
              try {
                await launchCommand({
                  name: "messages",
                  type: LaunchType.UserInitiated,
                  context: {
                    channel,
                    workspaceId: current.workspace.id,
                    workspaceName: current.workspace.name,
                  },
                });
              } catch (launchError) {
                await showFailureToast(launchError, {
                  title: `Could Not Open ${title} Messages`,
                });
              }
            }}
          />
          {refreshAction}
          {connectAction}
        </>
      ) : needsConnection || accessError ? (
        <>
          {connectAction}
          {refreshAction}
        </>
      ) : (
        <>
          {refreshAction}
          {connectAction}
        </>
      )}
      {error && <Action.CopyToClipboard title="Copy Error Details" content={error.message} />}
    </ActionPanel>
  );
  const emptyState = (
    <Widget.EmptyState
      title={needsConnection ? "Connect Bird" : accessError ? accessError.title : `Could not load ${title} metrics`}
      subtitle={
        needsConnection
          ? "Sign in to see channel metrics"
          : accessError
            ? accessError.message
            : "Try Refresh Metrics or check your connection"
      }
    />
  );
  if (display === "trends")
    return (
      <Widget.Charts isLoading={isLoading} actions={actions}>
        {emptyState}
        {current?.trends?.map((trend) => {
          const metric = current.metrics.find((item) => item.id === trend.id)!;
          const color = metric.id === "failed" ? Color.Red : metric.id === "accepted" ? Color.Purple : Color.Blue;
          return (
            <Widget.Charts.Item
              key={metric.id}
              id={metric.id}
              title={`${shortTitle} ${metric.title.toLowerCase()} · ${periodTitle}`}
              points={trend.points}
              min={0}
              color={color}
              accessories={[
                {
                  text: metricValue(metric),
                  tooltip: `${context}\n${metric.description}\nPeriod total: ${metric.value?.toLocaleString()}.\n${channel === "email" ? "Events are counted when they occur." : "Outcomes are attributed to when Bird accepted the message, including later receipts."} The current ${current.grain} is incomplete.`,
                },
              ]}
            />
          );
        })}
      </Widget.Charts>
    );
  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {emptyState}
      {current?.metrics.map((metric) => (
        <Widget.Stats.Item
          key={metric.id}
          id={metric.id}
          title={`${shortTitle} ${metric.title.toLowerCase()} · ${periodTitle}`}
          value={metricValue(metric)}
          fraction={metric.rate && metric.value !== null ? metric.value : undefined}
          color={Color.Blue}
          tooltip={`${context}\n${metric.description}${metric.value === null ? " No applicable messages in this period." : ` Value: ${metric.value.toLocaleString()}.`}`}
        />
      ))}
    </Widget.Stats>
  );
}
