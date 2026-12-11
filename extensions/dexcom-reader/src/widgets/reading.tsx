import { Action, ActionPanel, Widget, getPreferenceValues } from "@raycast/api";
import { STALE_MS, ago, formatReading, staleReason } from "../lib/readings";
import { useReadings } from "../lib/useReadings";

// Only the latest reading is shown, so ask for a short window.
const MINUTES = 30;

export default function ReadingWidget() {
  const { unit = "mg/dL", showAge = true } =
    getPreferenceValues<Preferences.Widgets.Reading>();
  const mmol = unit === "mmol/L";

  const { data, error, isLoading, revalidate } = useReadings(MINUTES, mmol);

  const actions = (
    <ActionPanel>
      <Action title="Refresh" onAction={revalidate} />
    </ActionPanel>
  );

  const latest = data?.[data.length - 1];
  const age = latest ? Date.now() - latest.time : 0;
  const stale = age > STALE_MS || Boolean(error);

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {latest && (
        <Widget.Stats.Item
          id="reading"
          // Like the history widget, the age still shows while stale even if switched off.
          title={showAge || stale ? ago(age) : ""}
          value={formatReading(latest)}
          isStale={stale}
          tooltip={staleReason(error, stale)}
          actions={actions}
        />
      )}
      <Widget.EmptyState
        title={error ? "Couldn't reach Dexcom" : "No recent reading"}
        subtitle={error?.message ?? `Nothing in the last ${MINUTES} minutes`}
      />
    </Widget.Stats>
  );
}
