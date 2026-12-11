import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { STATUS_COLOR } from "../detail";
import { loadOccurrences, occurrenceLabel, openJourneys } from "../followed-trains";
import { isInvalidKey } from "../lib/errors";
import { FollowedOccurrence, sameDay, trainStatus } from "../lib/trains";

// Raycast keeps the card as rendered until its next run, so it shows clock times, never "in 24 min".
// A next-day train always says so, whatever its status
function label(occurrence: FollowedOccurrence, now: Date): string {
  const text = occurrenceLabel(occurrence);
  if (sameDay(new Date(occurrence.day), now)) return text;
  return text === "Scheduled" ? "Tomorrow" : `Tomorrow · ${text}`;
}

// "Nice-Ville (Nice)" → "Nice-Ville": the city only repeats the station name in a small card
const station = (name: string) => name.replace(/ \([^)]*\)$/, "");

export default function FollowedTrainsWidget() {
  const { sncfApiKey } = getPreferenceValues<Preferences.Widgets.Followed>();
  // No manifest interval: the card refreshes when Root Search shows it, so the API quota is not spent in the background
  const { data, isLoading, error, revalidate } = useCachedPromise(loadOccurrences, [sncfApiKey], {
    keepPreviousData: true,
    // The card shows the error itself: data hooks never toast in a widget
    onError: () => undefined,
  });
  const now = new Date();
  const invalidKey = Boolean(error && isInvalidKey(error));
  // Soonest first, and Raycast keeps at most 12 stats
  const occurrences = invalidKey ? [] : (data ?? []).slice(0, 12);

  return (
    // One train per page on quarter and third cards, paged with dots
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {invalidKey && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          <Action title="Open Journeys" icon={Icon.List} onAction={openJourneys} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {invalidKey ? (
        <Widget.EmptyState title="Invalid API key" subtitle="Check it in the extension preferences" />
      ) : error ? (
        <Widget.EmptyState title="Could not load followed trains" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No followed trains" subtitle="Follow a train from a journey's trains (⌘F)" />
      )}
      {occurrences.map((occurrence) => {
        const { followed, train } = occurrence;
        // One journey failing sets only its own error, not the hook's
        const failure = error ?? occurrence.error;
        return (
          <Widget.Stats.Item
            key={`${followed.departure.code}>${followed.arrival.code}@${followed.departureTime}`}
            value={followed.departureTime}
            title={`${station(followed.departure.name)} → ${station(followed.arrival.name)} · ${label(occurrence, now)}`}
            // A full ring in the status color, as a status light
            fraction={1}
            color={train ? STATUS_COLOR[trainStatus(train).kind] : Color.SecondaryText}
            // Raycast marks a failed train with a clock; the error shows on hover
            isStale={Boolean(failure)}
            tooltip={failure?.message}
          />
        );
      })}
    </Widget.Stats>
  );
}
