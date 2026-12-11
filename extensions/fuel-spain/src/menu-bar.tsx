import {
  Icon,
  MenuBarExtra,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getData } from "./data";
import { euro, fuels, mapsUrl, rank, type Preferences } from "./core";
export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const { data, isLoading, error } = usePromise(() => getData(), []);
  let result: ReturnType<typeof rank> | undefined,
    message = error?.message;
  if (data) {
    try {
      result = rank(data.data, prefs, prefs.fuel || "g95");
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
  }
  const stations = result?.stations || [],
    best = stations[0];
  return (
    <MenuBarExtra
      icon={Icon.Pin}
      title={
        best ? `${data?.stale ? "~ " : ""}${euro(best.price, 3)}` : undefined
      }
      isLoading={isLoading}
      tooltip={`Fuel Spain · ${fuels[prefs.fuel || "g95"][0]}`}
    >
      <MenuBarExtra.Section title={result?.origin || prefs.municipality}>
        {message ? (
          <MenuBarExtra.Item title={message} />
        ) : stations.length ? (
          stations
            .slice(0, 5)
            .map((s) => (
              <MenuBarExtra.Item
                key={s.id}
                title={`${s.name} · ${euro(s.price, 3)}/L`}
                subtitle={`${s.municipality} · ${s.distance.toFixed(1)} km`}
                onAction={() => open(mapsUrl(s))}
              />
            ))
        ) : (
          <MenuBarExtra.Item title={isLoading ? "Loading…" : "No Results"} />
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section
        title={
          data
            ? `${data.stale ? "Cached data · " : ""}${data.data.date}`
            : "Fuel Spain"
        }
      >
        <MenuBarExtra.Item
          title="View All Fuel Stations"
          onAction={() =>
            launchCommand({ name: "search", type: LaunchType.UserInitiated })
          }
        />
        <MenuBarExtra.Item
          title="Configure Fuel Spain"
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
