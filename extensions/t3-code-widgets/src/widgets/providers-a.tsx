import { getPreferenceValues, Widget } from "@raycast/api";
import { useMemo } from "react";
import { providerRows, widgetRows } from "../model";
import { CardActions, providerIcon, quotas, workingSpinner } from "../presentation";
import { preferenceSettings, ringRows } from "../provider-rings";
import { useRingSettings } from "../ring-settings";
import { useActivity } from "../use-activity";

// Keep the Twin Rings entry point so existing pins survive the consolidation.
export default function Providers() {
  const { machines, loading, error } = useActivity("providers");
  const saved = useRingSettings(true);
  const prefs = getPreferenceValues<Preferences.Widgets.ProvidersA>();
  const settings = saved && preferenceSettings(prefs, saved);
  const providers = useMemo(() => providerRows(machines), [machines]);
  const rows = widgetRows(settings ? ringRows(providers, settings) : [], prefs.limit);
  return (
    <Widget.List layout="rows" isLoading={loading || !settings} actions={<CardActions configureUsage />}>
      <Widget.EmptyState
        title={error ?? (settings?.providers.length ? "No selected providers online" : "No providers enabled")}
      />
      {rows.map((p) => (
        <Widget.List.Item
          key={p.id}
          id={p.id}
          title={p.name}
          icon={{
            value: providerIcon(p.driver),
            tooltip: p.name + " · " + p.machine,
          }}
          accessories={quotas(p.windows, p.hint, p.active ? workingSpinner : undefined, settings)}
          actions={<CardActions id={p.actionId} configureUsage />}
        />
      ))}
    </Widget.List>
  );
}
