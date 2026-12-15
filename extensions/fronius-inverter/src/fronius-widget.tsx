import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  environment,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { normalizeBaseUrlOrUndefined } from "./api";
import { hotWaterStats, powerFlowStats, type ReadingGroup } from "./power-flow-stats";
import { SAMPLE_INTERVAL, updateTrends } from "./widget-trends";

import { readWidgetPowerFlow } from "./widget-power-flow";

type Card = "power-flow" | "hot-water";

async function readMeasurements(baseUrl: string, card: Card, chart: boolean) {
  const { Body, Head } = await readWidgetPowerFlow(baseUrl, environment.supportPath);
  const readings =
    card === "hot-water" ? hotWaterStats(Body.Data) : powerFlowStats(Body.Data.Site, Body.Data.Inverters);
  const time = Date.parse(Head.Timestamp);
  const points = chart ? updateTrends(baseUrl, card, time, readings) : {};
  return { readings, time, points };
}

export function FroniusWidget({ card }: { card: Card }) {
  const prefs = getPreferenceValues<Preferences>();
  const hotWater = card === "hot-water";
  const chart = (hotWater ? prefs.hotWaterDisplay : prefs.powerFlowDisplay) === "trend";
  const baseUrl = normalizeBaseUrlOrUndefined(prefs.baseUrl ?? "");
  const show: Record<ReadingGroup, boolean> = {
    solar: prefs.showSolar !== false,
    grid: prefs.showGrid !== false,
    home: prefs.showHome !== false,
    battery: prefs.showBattery !== false,
    temperature: prefs.hotWaterReadings !== "heater",
    heater: prefs.hotWaterReadings !== "temperature",
  };
  const { data, error, isLoading, revalidate } = useCachedPromise(readMeasurements, [baseUrl ?? "", card, chart], {
    execute: Boolean(baseUrl),
    keepPreviousData: false,
    onError: () => {},
  });
  useEffect(() => {
    if (!baseUrl) return;
    const timer = setInterval(() => {
      void revalidate();
    }, SAMPLE_INTERVAL);
    return () => clearInterval(timer);
  }, [baseUrl, revalidate]);
  const readings = baseUrl ? (data?.readings?.filter((r) => show[r.group]).slice(0, 12) ?? []) : [];
  const time = data?.time;
  const timed = typeof time === "number" && Number.isFinite(time);
  const stale = Boolean(error) || !timed || Date.now() - time > 2 * SAMPLE_INTERVAL;
  const measuredAt = timed ? new Date(time).toLocaleString() : undefined;
  const empty = !baseUrl
    ? "Set the inverter URL"
    : error
      ? "Inverter unavailable"
      : !hotWater && !show.solar && !show.grid && !show.home && !show.battery
        ? "No readings selected"
        : hotWater
          ? "No selected Ohmpilot readings"
          : "No selected power readings";
  const placeholder = (
    <Widget.EmptyState
      title={empty}
      subtitle={error ? "Check the local network and retry" : "Check the readings in extension settings"}
    />
  );
  const actions = (
    <ActionPanel>
      {baseUrl && (
        <Action
          title="Open Fronius Dashboard"
          icon={Icon.AppWindow}
          onAction={async () => {
            try {
              await launchCommand({ name: "dashboard", type: LaunchType.UserInitiated });
            } catch (error) {
              await showFailureToast(error, { title: "Could not open Fronius Dashboard" });
            }
          }}
        />
      )}
      {baseUrl && <Action title="Refresh Readings" icon={Icon.ArrowClockwise} onAction={revalidate} />}
      <Action title="Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
  const loading = Boolean(baseUrl) && isLoading;
  if (chart)
    return (
      <Widget.Charts isLoading={loading} actions={actions}>
        {placeholder}
        {readings.map((r) => {
          const points = data?.points?.[r.id] ?? [];
          const detail = stale
            ? measuredAt
              ? "Last measured " + measuredAt
              : "Measurement time unavailable"
            : points.length < 2
              ? "Waiting for a second five-minute interval"
              : points.length + " consecutive five-minute intervals";
          return (
            <Widget.Charts.Item
              key={r.id}
              title={r.title}
              points={points}
              accessories={[
                {
                  text: stale ? "Stale · " + r.value : r.value,
                  tooltip:
                    r.group === "grid"
                      ? detail + " · Positive values mean grid import, negative values mean export"
                      : detail,
                },
              ]}
            />
          );
        })}
      </Widget.Charts>
    );
  return (
    <Widget.Stats isLoading={loading} actions={actions}>
      {placeholder}
      {readings.map((r) => (
        <Widget.Stats.Item
          key={r.id}
          title={r.title}
          value={r.value}
          isStale={stale}
          tooltip={measuredAt ? "Measured " + measuredAt : "Measurement time unavailable"}
        />
      ))}
    </Widget.Stats>
  );
}
