import {
  Color,
  Icon,
  LaunchType,
  MenuBarExtra,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { STATUS_COLOR } from "./detail";
import { fetchFollowedOccurrences } from "./lib/api";
import { isInvalidKey } from "./lib/errors";
import { getFollowedTrains } from "./lib/storage";
import {
  FollowedOccurrence,
  firstSection,
  formatRelative,
  occurrenceDeparture,
  statusLabel,
  trainStatus,
} from "./lib/trains";
import { Preferences } from "./types";

async function loadOccurrences(apiKey: string): Promise<FollowedOccurrence[]> {
  return fetchFollowedOccurrences(apiKey, await getFollowedTrains(), new Date());
}

const openJourneys = () => launchCommand({ name: "list", type: LaunchType.UserInitiated });

// The scheduled time names the train, the suffix carries its state: "17:12 +8", "17:12 ✕"
function menuTitle(occurrence: FollowedOccurrence): string {
  const { followed, train } = occurrence;
  if (!train) return followed.departureTime;
  const status = trainStatus(train);
  if (status.kind === "delayed") return `${followed.departureTime} +${status.delayMinutes}`;
  if (status.kind === "cancelled") return `${followed.departureTime} ✕`;
  return followed.departureTime;
}

export default function FollowedTrainsMenuBar() {
  const { sncfApiKey } = getPreferenceValues<Preferences>();
  // isLoading must stay true until the data is there, or Raycast unloads the command too early
  const { data, isLoading, error, revalidate } = useCachedPromise(loadOccurrences, [sncfApiKey], {
    keepPreviousData: true,
    // The menu shows the error itself
    onError: () => undefined,
  });
  const now = new Date();
  const occurrences = data ?? [];
  const first = occurrences[0];

  if (error && isInvalidKey(error)) {
    return (
      <MenuBarExtra icon={Icon.Train} isLoading={isLoading}>
        <MenuBarExtra.Item title="Invalid API key" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra>
    );
  }

  return (
    <MenuBarExtra icon={Icon.Train} title={first ? menuTitle(first) : undefined} isLoading={isLoading}>
      {error && <MenuBarExtra.Item title={error.message} icon={Icon.ExclamationMark} />}
      {!isLoading && !error && occurrences.length === 0 && (
        <MenuBarExtra.Item
          title="Follow a train from a journey's trains (⌘F)"
          icon={Icon.Star}
          onAction={openJourneys}
        />
      )}
      {occurrences.map((occurrence) => {
        const { followed, train } = occurrence;
        const info = train && firstSection(train.journey)?.train;
        const status = train && trainStatus(train);
        return (
          <MenuBarExtra.Section
            key={`${followed.departure.code}>${followed.arrival.code}@${followed.departureTime}`}
            title={info ? `${followed.departureTime} · ${info.code} ${info.number}` : followed.departureTime}
          >
            <MenuBarExtra.Item
              icon={{
                source: Icon.CircleFilled,
                tintColor: status ? STATUS_COLOR[status.kind] : Color.SecondaryText,
              }}
              title={`${followed.departure.name} → ${followed.arrival.name}`}
              subtitle={`${formatRelative(occurrenceDeparture(occurrence), now)} · ${status ? statusLabel(status) : "Not running"}`}
              onAction={openJourneys}
            />
          </MenuBarExtra.Section>
        );
      })}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Journeys" icon={Icon.List} onAction={openJourneys} />
        <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
