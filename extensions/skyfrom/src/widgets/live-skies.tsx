import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { CopyAction, SettingsAction, WallpaperAction } from "../components/selection-actions";
import { messageFor } from "../lib/command-ui";
import { getDefaultSelection, readLocations } from "../lib/locations";
import { getSky, skyPage } from "../lib/skyfrom-api";

async function getSkies() {
  const state = await readLocations();
  const selection = await getDefaultSelection({ forceNow: true, state });
  const cities = [
    ...new Map(
      [...(selection ? [selection.city] : []), ...state.favorites.map(({ city }) => city)].map((city) => [
        city.slug,
        city,
      ]),
    ).values(),
  ].slice(0, 6);
  const results = await Promise.allSettled(cities.map((city) => getSky({ city })));
  const skies = results.flatMap((result, index) =>
    result.status === "fulfilled"
      ? [
          {
            city: cities[index],
            isDefault: cities[index].slug === selection?.city.slug,
            time: result.value.value.local.slice(11),
            color: result.value.value.colors[Math.floor(result.value.value.colors.length / 2)],
            colors: result.value.value.colors,
            stale: result.value.stale,
          },
        ]
      : [],
  );
  const failure = results.find((result) => result.status === "rejected");
  if (!skies.length && failure) throw failure.reason;
  return skies;
}

/** Up to `count` colors spread evenly across the gradient, ends included. */
function sample(colors: string[], count: number) {
  if (colors.length <= count) return colors;
  return Array.from({ length: count }, (_, index) => colors[Math.round((index * (colors.length - 1)) / (count - 1))]);
}

function open(name: "current-sky" | "explore-sky" | "favorite-skies") {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

export default function LiveSkies() {
  const { data, error, isLoading, revalidate } = useCachedPromise(getSkies, [], { onError: () => undefined });
  const warning = error && !data?.length ? messageFor(error) : undefined;
  // A lone city would leave most of the card empty, so its gradient fills the remaining tiles.
  const only = data?.length === 1 ? data[0] : undefined;
  const gradient = only ? [...new Set(sample(only.colors, 3).map((hex) => hex.toUpperCase()))] : [];
  return (
    <Widget.List
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Open Current Sky" icon={Icon.Sun} onAction={() => open("current-sky")} />
          <Action title="Change Location" icon={Icon.Pin} onAction={() => open("explore-sky")} />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <SettingsAction />
        </ActionPanel>
      }
    >
      {data?.map(({ city, isDefault, time, color, stale }) => (
        <Widget.List.Item
          key={city.slug}
          id={city.slug}
          title={city.name}
          subtitle={time}
          icon={{ source: Icon.CircleFilled, tintColor: color }}
          accessories={stale ? [{ text: "Cached" }] : []}
          actions={
            <ActionPanel>
              {isDefault ? (
                <Action title="Open Current Sky" icon={Icon.Sun} onAction={() => open("current-sky")} />
              ) : (
                <Action title="Open Favorite Skies" icon={Icon.Star} onAction={() => open("favorite-skies")} />
              )}
              <CopyAction sky={{ city }} />
              <WallpaperAction sky={{ city }} />
              <Action.OpenInBrowser title="Open in SkyFrom" url={skyPage({ city })} />
            </ActionPanel>
          }
        />
      ))}
      {gradient.map((hex, index) => (
        <Widget.List.Item
          key={hex}
          id={`${only?.city.slug}-color-${hex}`}
          title={hex}
          subtitle={`Sky Color ${index + 1}`}
          icon={{ source: Icon.CircleFilled, tintColor: hex }}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Color" content={hex} />
              {only && <CopyAction sky={{ city: only.city }} />}
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={warning ? "Couldn’t Load Sky" : "Choose a Default City"}
        subtitle={warning ?? "Choose a city in Explore Sky or enter a city in extension settings."}
      />
    </Widget.List>
  );
}
