import { Action, ActionPanel, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  STALE_MS,
  ago,
  fetchHistory,
  formatReading,
  staleReason,
} from "../lib/readings";

// Only the latest reading is shown, so ask for a short window.
const MINUTES = 30;

// This widget's own setting: whether to show the time since the reading under it.
type ReadingPrefs = { showAge?: boolean };

// Extension-wide settings for the unit and thresholds.
type UnitPrefs = { unit?: string; low?: string; high?: string };

export default function ReadingWidget() {
  const { unit = "mg/dL", showAge = true } = getPreferenceValues<
    UnitPrefs & ReadingPrefs
  >();
  const mmol = unit === "mmol/L";

  const { data, error, isLoading, revalidate } = useCachedPromise(
    fetchHistory,
    [MINUTES, mmol],
  );

  const actions = (
    <ActionPanel>
      <Action title="Refresh" onAction={revalidate} />
    </ActionPanel>
  );

  const latest = data?.[data.length - 1];

  if (!latest) {
    return (
      <Widget.Stats isLoading={isLoading} actions={actions}>
        <Widget.EmptyState
          title={error ? "Couldn't reach Dexcom" : "No recent reading"}
          subtitle={error?.message ?? `Nothing in the last ${MINUTES} minutes`}
        />
      </Widget.Stats>
    );
  }

  const age = Date.now() - latest.time;
  const stale = age > STALE_MS || Boolean(error);

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      <Widget.Stats.Item
        id="reading"
        // Like the history widget, the age still shows while stale even if switched off.
        title={showAge || stale ? ago(age) : ""}
        value={formatReading(latest)}
        isStale={stale}
        tooltip={staleReason(error, stale)}
        actions={actions}
      />
    </Widget.Stats>
  );
}
