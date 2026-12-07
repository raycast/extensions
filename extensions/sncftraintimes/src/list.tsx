import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";
import Add from "./add";
import { ApiErrorView, onApiError } from "./components/api-error";
import Detail, { STATUS_COLOR } from "./detail";
import { fetchFollowedOccurrences, fetchNextDeparture } from "./lib/api";
import { isInvalidKey, isOutdatedJourney } from "./lib/errors";
import { addJourney, deleteJourney, getFollowedTrains, getJourneys, unfollowTrain } from "./lib/storage";
import {
  FollowedOccurrence,
  Train,
  baseDeparture,
  firstSection,
  formatRelative,
  formatTime,
  occurrenceDeparture,
  sameJourney,
  statusLabel,
  trainStatus,
} from "./lib/trains";
import { FollowedTrain, Journey, Preferences } from "./types";

type NextDeparture = { train?: Train; outdated?: boolean };

const journeyKey = (journey: Journey) => `${journey.departure.code}>${journey.arrival.code}`;
const journeyTitle = (journey: Journey) => `${journey.departure.name} → ${journey.arrival.name}`;
const sameTrain = (a: FollowedTrain, b: FollowedTrain) => sameJourney(a, b) && a.departureTime === b.departureTime;

// One failing journey (outdated ids, network) must not hide the others; only an invalid key stops everything
async function fetchNextDepartures(apiKey: string, journeys: Journey[]) {
  const now = new Date();
  const results = await Promise.allSettled(journeys.map((journey) => fetchNextDeparture(apiKey, journey, now)));
  const next: Record<string, NextDeparture> = {};
  results.forEach((result, i) => {
    if (result.status === "rejected" && isInvalidKey(result.reason)) throw result.reason;
    next[journeyKey(journeys[i])] =
      result.status === "fulfilled" ? { train: result.value } : { outdated: isOutdatedJourney(result.reason) };
  });
  return next;
}

function statusTag(train: Train): List.Item.Accessory {
  const status = trainStatus(train);
  return { tag: { value: statusLabel(status), color: STATUS_COLOR[status.kind] } };
}

const OUTDATED_TAG: List.Item.Accessory = {
  tag: { value: "Outdated", color: Color.Red },
  tooltip: "SNCF changed its station IDs on 24/11/2026. Delete this journey and add it again.",
};

function occurrenceTag({ train, error }: FollowedOccurrence): List.Item.Accessory {
  if (train) return statusTag(train);
  if (isOutdatedJourney(error)) return OUTDATED_TAG;
  if (error) return { tag: { value: "Error", color: Color.Red }, tooltip: error.message };
  return { tag: { value: "Not running", color: Color.SecondaryText } };
}

export default function ListJourneys() {
  const { sncfApiKey } = getPreferenceValues<Preferences>();
  // Display clock only: fetchers take their own time, so the cache key stays stable between launches
  const [now, setNow] = useState(() => new Date());

  const {
    data: stored,
    isLoading: storageLoading,
    revalidate: reloadStorage,
  } = usePromise(async () => ({ journeys: await getJourneys(), followed: await getFollowedTrains() }), [], {
    failureToastOptions: { title: "Error while displaying journeys" },
  });
  const journeys = stored?.journeys ?? [];
  const followed = stored?.followed ?? [];

  const {
    data: occurrences = [],
    isLoading: followedLoading,
    error: followedError,
    revalidate: reloadOccurrences,
  } = useCachedPromise(
    (apiKey: string, followed: FollowedTrain[]) => fetchFollowedOccurrences(apiKey, followed, new Date()),
    [sncfApiKey, followed],
    {
      execute: followed.length > 0,
      keepPreviousData: true,
      onError: onApiError,
    },
  );

  const {
    data: nextDepartures,
    isLoading: nextLoading,
    error: nextError,
    revalidate: reloadNextDepartures,
  } = useCachedPromise(fetchNextDepartures, [sncfApiKey, journeys], {
    execute: journeys.length > 0,
    keepPreviousData: true,
    onError: onApiError,
  });

  const keyError = [followedError, nextError].find(isInvalidKey);
  if (keyError) return <ApiErrorView error={keyError} />;

  const refresh = () => {
    setNow(new Date());
    reloadStorage();
    if (followed.length > 0) reloadOccurrences();
    if (journeys.length > 0) reloadNextDepartures();
  };

  // Drop occurrences of trains unfollowed since the last fetch
  const visibleOccurrences = occurrences.filter((o) => followed.some((f) => sameTrain(f, o.followed)));

  // Refresh stays second (⌘↵): that slot must not change saved data
  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );
  const preferencesAction = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );

  const onUnfollow = async (train: FollowedTrain) => {
    await unfollowTrain(train);
    await showToast({ title: `Stopped following the ${train.departureTime} train` });
    reloadStorage();
  };

  const onAddReturn = async (journey: Journey) => {
    const back = { departure: journey.arrival, arrival: journey.departure };
    if (journeys.some((j) => sameJourney(j, back))) {
      await showToast({ title: "The return journey is already in your journeys" });
      return;
    }
    await addJourney(back);
    await showToast({ title: `Added ${journeyTitle(back)}`, style: Toast.Style.Success });
    reloadStorage();
  };

  const onDelete = async (journey: Journey) => {
    await deleteJourney(journey);
    await showToast({ title: `Deleted ${journeyTitle(journey)}` });
    reloadStorage();
  };

  return (
    <List isLoading={storageLoading || followedLoading || nextLoading}>
      {visibleOccurrences.length > 0 && (
        <List.Section title="Followed Trains">
          {visibleOccurrences.map((occurrence) => (
            <FollowedItem
              key={`${journeyKey(occurrence.followed)}@${occurrence.followed.departureTime}`}
              occurrence={occurrence}
              now={now}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="View Trains"
                    icon={Icon.List}
                    target={<Detail journey={occurrence.followed} />}
                    onPop={reloadStorage}
                  />
                  {refreshAction}
                  <Action
                    title="Unfollow This Train"
                    icon={Icon.StarDisabled}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                    onAction={() => onUnfollow(occurrence.followed)}
                  />
                  {preferencesAction}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.Section title="Journeys">
        {journeys.map((journey) => {
          const next = nextDepartures?.[journeyKey(journey)];
          const accessories: List.Item.Accessory[] = [];
          if (next?.train) {
            accessories.push(
              { text: `next ${formatTime(baseDeparture(next.train.journey), now)}` },
              statusTag(next.train),
            );
          } else if (next?.outdated) {
            accessories.push(OUTDATED_TAG);
          }
          return (
            <List.Item
              key={journeyKey(journey)}
              icon={Icon.Train}
              title={journeyTitle(journey)}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="View Trains"
                    icon={Icon.List}
                    target={<Detail journey={journey} />}
                    onPop={reloadStorage}
                  />
                  {refreshAction}
                  <Action
                    title="Add Return Journey"
                    icon={Icon.Switch}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                    onAction={() => onAddReturn(journey)}
                  />
                  <Action
                    title="Delete"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => onDelete(journey)}
                  />
                  {preferencesAction}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {!storageLoading && (
        <List.EmptyView
          title="No journeys, you can use the 'Add' command to add journey"
          actions={
            <ActionPanel>
              <Action.Push title="Add Journey" icon={Icon.Plus} target={<Add />} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function FollowedItem({
  occurrence,
  now,
  actions,
}: {
  occurrence: FollowedOccurrence;
  now: Date;
  actions: React.ReactNode;
}) {
  const { followed, train } = occurrence;
  const info = train && firstSection(train.journey)?.train;
  const accessories = [{ text: formatRelative(occurrenceDeparture(occurrence), now) }, occurrenceTag(occurrence)];
  return (
    <List.Item
      icon={{ source: Icon.Star, tintColor: Color.Yellow }}
      // The scheduled time names the train; the countdown and the tag carry the delay
      title={`${followed.departureTime} ${journeyTitle(followed)}`}
      subtitle={info ? `${info.code} · ${info.number}` : undefined}
      accessories={accessories}
      actions={actions}
    />
  );
}
