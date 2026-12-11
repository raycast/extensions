import {
  Icon,
  MenuBarExtra,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { getData } from "./data";
import { euro, fuels, resolveFuel, mapsUrl, rank } from "./core";
export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const { data, isLoading, error } = usePromise(() => getData(), []);
  let result: ReturnType<typeof rank> | undefined,
    message = error?.message;
  if (data) {
    try {
      result = rank(data.data, prefs, resolveFuel(prefs.fuel));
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
      tooltip={`Fuel Spain · ${fuels[resolveFuel(prefs.fuel)][0]}`}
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
          onAction={async () => {
            try {
              await launchCommand({
                name: "search",
                type: LaunchType.UserInitiated,
              });
            } catch (error) {
              await showFailureToast(error, {
                title: "Unable to Open Fuel Station Search",
              });
            }
          }}
        />
        <MenuBarExtra.Item
          title="Configure Fuel Spain"
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
