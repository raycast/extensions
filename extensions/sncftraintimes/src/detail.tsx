import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  environment,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";
import { ApiErrorView, onApiError } from "./components/api-error";
import { fetchTrains } from "./lib/api";
import { routeMarkdown } from "./lib/route";
import { followTrain, getFollowedTrains, unfollowTrain } from "./lib/storage";
import {
  HOUR_OPTIONS,
  Train,
  TrainStatus,
  baseDeparture,
  departureClock,
  formatDuration,
  formatTime,
  requestDate,
  sameJourney,
  statusLabel,
  trainStatus,
} from "./lib/trains";
import { FollowedTrain, Journey, Preferences } from "./types";

export const STATUS_COLOR: Record<TrainStatus["kind"], Color> = {
  cancelled: Color.Red,
  delayed: Color.Orange,
  onTime: Color.Green,
  scheduled: Color.SecondaryText,
};

export default function Detail({ journey }: { journey: Journey }) {
  const { sncfApiKey } = getPreferenceValues<Preferences>();
  const [choice, setChoice] = useState("now");
  // Display clock only: the search start is computed inside the fetcher, so the cache key stays stable between launches
  const [now, setNow] = useState(() => new Date());
  const [isShowingDetail, setIsShowingDetail] = useState(true);

  const {
    data: trains = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    (apiKey: string, journey: Journey, choice: string) => fetchTrains(apiKey, journey, requestDate(choice, new Date())),
    [sncfApiKey, journey, choice],
    {
      keepPreviousData: true,
      onError: onApiError,
    },
  );
  const { data: followed = [], revalidate: reloadFollowed } = usePromise(getFollowedTrains);

  const errorView = error ? ApiErrorView({ error }) : null;
  if (errorView) return errorView;

  const asFollowed = (train: Train): FollowedTrain => ({ ...journey, departureTime: departureClock(train.journey) });
  const isFollowed = (train: Train) =>
    followed.some((f) => sameJourney(f, journey) && f.departureTime === departureClock(train.journey));

  const toggleFollow = async (train: Train) => {
    const target = asFollowed(train);
    if (isFollowed(train)) {
      await unfollowTrain(target);
      await showToast({ title: `Stopped following the ${target.departureTime} train` });
    } else {
      await followTrain(target);
      await showToast({ title: `Following the ${target.departureTime} train`, style: Toast.Style.Success });
    }
    reloadFollowed();
  };

  return (
    <List
      navigationTitle={`${journey.departure.name} → ${journey.arrival.name}`}
      isLoading={isLoading}
      isShowingDetail={isShowingDetail && trains.length > 0}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Departure Time"
          value={choice}
          onChange={(value) => {
            if (value === choice) return;
            setChoice(value);
            setNow(new Date());
          }}
        >
          <List.Dropdown.Item title="Now" value="now" />
          {HOUR_OPTIONS.map((hour) => (
            <List.Dropdown.Item key={hour} title={hour} value={hour} />
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          title="Could not load trains"
          description={error.message}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView title="No train at this time" icon={Icon.Train} />
      )}
      {trains.map((train, index) => {
        const status = trainStatus(train);
        const followedTrain = isFollowed(train);
        const accessories: List.Item.Accessory[] = [];
        if (followedTrain)
          accessories.push({ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Followed" });
        if (status.kind === "delayed" || status.kind === "cancelled") {
          accessories.push({ text: { value: statusLabel(status), color: STATUS_COLOR[status.kind] } });
        }
        return (
          <List.Item
            key={`${index}-${departureClock(train.journey)}`}
            icon={{ source: Icon.CircleFilled, tintColor: STATUS_COLOR[status.kind] }}
            title={formatTime(baseDeparture(train.journey), now)}
            subtitle={`→ ${formatTime(train.journey.arrivalTime, now)}`}
            accessories={accessories}
            detail={<TrainDetail train={train} status={status} now={now} />}
            actions={
              <ActionPanel>
                {followedTrain ? (
                  <Action
                    title="Unfollow This Train"
                    icon={Icon.StarDisabled}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                    onAction={() => toggleFollow(train)}
                  />
                ) : (
                  <Action
                    title="Follow This Train"
                    icon={Icon.Star}
                    shortcut={{ modifiers: ["cmd"], key: "f" }}
                    onAction={() => toggleFollow(train)}
                  />
                )}
                <Action
                  title={isShowingDetail ? "Hide Details" : "Show Details"}
                  icon={Icon.Sidebar}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  onAction={() => setIsShowingDetail((shown) => !shown)}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => {
                    setNow(new Date());
                    revalidate();
                  }}
                />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function TrainDetail({ train, status, now }: { train: Train; status: TrainStatus; now: Date }) {
  const { journey } = train;
  const first = journey.sections[0];
  const causes = [...new Set(journey.sections.flatMap((s) => (s.disruptions ?? []).flatMap((d) => d.messages ?? [])))];
  return (
    <List.Item.Detail
      markdown={routeMarkdown(journey.sections, now, environment.appearance)}
      metadata={
        <List.Item.Detail.Metadata>
          {first?.train && (
            <List.Item.Detail.Metadata.TagList title="Train">
              <List.Item.Detail.Metadata.TagList.Item
                text={`${first.train.code} ${first.train.number}`}
                color={`#${first.train.color}`}
              />
            </List.Item.Detail.Metadata.TagList>
          )}
          {first?.train && <List.Item.Detail.Metadata.Label title="Network" text={first.train.network} />}
          {first?.train && <List.Item.Detail.Metadata.Label title="Direction" text={first.train.direction} />}
          {status.kind === "delayed" && (
            <List.Item.Detail.Metadata.Label
              title="Delay"
              text={{ value: statusLabel(status), color: STATUS_COLOR.delayed }}
            />
          )}
          {causes.length > 0 && <List.Item.Detail.Metadata.Label title="Cause" text={causes.join(", ")} />}
          <List.Item.Detail.Metadata.Label title="Real-time" text={first?.realtime ? "Yes" : "No"} />
          <List.Item.Detail.Metadata.Label title="Duration" text={formatDuration(journey.durationSeconds)} />
          {journey.co2Grams !== null && (
            <List.Item.Detail.Metadata.Label title="CO₂" text={`${(journey.co2Grams / 1000).toFixed(1)} kg`} />
          )}
          {journey.sections.length > 1 && (
            <List.Item.Detail.Metadata.Label title="Changes" text={String(journey.sections.length - 1)} />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
