import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccountSnapshot,
  ZenMuxAuthenticationError,
  fetchAccountSnapshot,
  formatCurrency,
  formatDateTime,
  formatPercentage,
  getUsagePercentage,
  readCachedSnapshot,
} from "../zenmux";

const RECENT_SNAPSHOT_MS = 2 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

type WidgetState = {
  isLoading: boolean;
  snapshot?: AccountSnapshot;
  failure?: "authentication" | "refresh";
};

export default function ZenMuxUsage() {
  const [state, setState] = useState<WidgetState>({ isLoading: true });
  const activeRequest = useRef<AbortController | null>(null);

  const refresh = useCallback(async (force = false) => {
    if (activeRequest.current) return;

    const request = new AbortController();
    activeRequest.current = request;
    let cached: AccountSnapshot | undefined;
    try {
      cached = readCachedSnapshot();
      if (
        !force &&
        cached &&
        cached.warnings.length === 0 &&
        Date.now() - Date.parse(cached.fetchedAt) < RECENT_SNAPSHOT_MS
      ) {
        setState({ isLoading: false, snapshot: cached });
        return;
      }

      setState((previous) => ({ ...previous, isLoading: true }));
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
      const snapshot = await fetchAccountSnapshot({ cache: true, signal });
      if (!request.signal.aborted) setState({ isLoading: false, snapshot });
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof ZenMuxAuthenticationError) {
        setState({ isLoading: false, failure: "authentication" });
      } else {
        setState({ isLoading: false, snapshot: cached, failure: "refresh" });
      }
    } finally {
      if (activeRequest.current === request) activeRequest.current = null;
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [refresh]);

  const { snapshot, failure } = state;
  const needsKey = failure === "authentication";
  const cachedTooltip =
    snapshot && failure === "refresh" ? `Cached · ${formatDateTime(snapshot.fetchedAt)}` : undefined;

  return (
    <Widget.List
      isLoading={state.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {needsKey ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : (
            <Action
              title="Show ZenMux Usage"
              onAction={() => launchCommand({ name: "show-details", type: LaunchType.UserInitiated })}
            />
          )}
          <Action title="Refresh Usage" icon={Icon.ArrowClockwise} onAction={() => refresh(true)} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={needsKey ? "Check Platform API Key" : failure ? "Couldn't Refresh ZenMux" : "No ZenMux Usage Data"}
        subtitle={needsKey ? "Check your key in extension settings" : failure ? "Try refreshing again" : undefined}
      />
      {getUsageReadings(snapshot).map(({ title, value }) => (
        <Widget.List.Item
          key={title}
          title={title}
          accessories={[
            value === undefined
              ? { icon: Icon.ExclamationMark, text: "—", tooltip: "Unavailable" }
              : { text: value, icon: cachedTooltip ? Icon.Clock : undefined, tooltip: cachedTooltip },
          ]}
        />
      ))}
    </Widget.List>
  );
}

function getUsageReadings(snapshot?: AccountSnapshot): { title: string; value?: string }[] {
  if (!snapshot) return [];

  const readings: { title: string; value?: string }[] = [];
  const windows = [
    { title: "5h left", quota: snapshot.subscription?.quota_5_hour },
    { title: "7d left", quota: snapshot.subscription?.quota_7_day },
  ];
  for (const { title, quota } of windows) {
    const used = quota && getUsagePercentage(quota);
    if (typeof used === "number" && Number.isFinite(used)) {
      readings.push({ title, value: formatPercentage(Math.min(1, Math.max(0, 1 - used))) });
    }
  }
  if (snapshot.warnings.some((warning) => warning.title === "Subscription")) {
    readings.push({ title: "Quota" });
  }

  const balance = snapshot.payg?.total_credits;
  if (typeof balance === "number" && Number.isFinite(balance)) {
    readings.push({ title: "PAYG", value: formatCurrency(balance, snapshot.payg?.currency ?? undefined) });
  } else if (snapshot.warnings.some((warning) => warning.title === "PAYG Balance")) {
    readings.push({ title: "PAYG" });
  }
  return readings;
}
