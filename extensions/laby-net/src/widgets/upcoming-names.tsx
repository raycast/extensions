import { Action, ActionPanel, Color, getPreferenceValues, Icon, openCommandPreferences, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import Service from "../service";

const service = new Service();
const timeFormat = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" });

async function loadNames(maxLength: number | undefined, ogOnly: boolean) {
  const names = await service.getUpcomingNames({ maxLength, ogOnly });
  return names
    .map((entry) => ({ ...entry, availableFrom: entry.availableFrom.getTime() }))
    .filter((entry) => entry.availableFrom > Date.now())
    .slice(0, 12);
}

export default function UpcomingNames() {
  const preferences = getPreferenceValues<Preferences.Widgets.UpcomingNames>();
  const maxLength = Number(preferences.maxLength) || undefined;
  const ogOnly = preferences.ogOnly ?? false;
  const isFiltered = maxLength !== undefined || ogOnly;
  const {
    data: names = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(loadNames, [maxLength, ogOnly], { keepPreviousData: true, onError: () => undefined });
  // Reload once the first name has dropped, so it doesn't stay listed while the card is visible.
  const nextDrop = names[0]?.availableFrom;
  useEffect(() => {
    if (nextDrop === undefined) return;
    const timeout = setTimeout(revalidate, Math.max(nextDrop - Date.now(), 0) + 1000);
    return () => clearTimeout(timeout);
  }, [nextDrop]);
  const openNames = <Action.OpenInBrowser title="Open Names on Laby.net" url="https://laby.net/names" />;
  const configure = <Action title="Filter Names" icon={Icon.Gear} onAction={openCommandPreferences} />;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {openNames}
          {configure}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load names" : "No upcoming names"}
        subtitle={
          error
            ? "Check your connection and try again"
            : isFiltered
              ? "No upcoming name matches your filters"
              : "Names that become available appear here"
        }
      />
      {names.map((entry) => (
        <Widget.List.Item
          key={entry.name}
          id={entry.name}
          icon={
            entry.og
              ? { value: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "OG name" }
              : { value: { source: Icon.Clock, tintColor: Color.SecondaryText }, tooltip: "Becomes available" }
          }
          title={entry.name}
          accessories={[
            { text: timeFormat.format(entry.availableFrom), tooltip: dateFormat.format(entry.availableFrom) },
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Name" content={entry.name} />
              {openNames}
              {configure}
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
