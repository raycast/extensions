import { Action, ActionPanel, Icon, launchCommand, LaunchType, showToast, Toast, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";

import { TimeEntry } from "../types";
import { formatLocalTime, formatLocation, getCityDisplayName, getFlagEmoji, loadSavedCities } from "../utils";

const MAX_WIDGET_ITEMS = 12;

function useMinuteTick(onTick?: () => void) {
  const [, setTick] = useState(0);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const fire = () => {
      setTick((tick) => tick + 1);
      onTick?.();
    };
    const delay = 60_000 - (Date.now() % 60_000);
    const timeoutId = setTimeout(() => {
      fire();
      intervalId = setInterval(fire, 60_000);
    }, delay);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId !== undefined) {
        clearInterval(intervalId);
      }
    };
  }, [onTick]);
}

async function openManageTimeZones() {
  try {
    await launchCommand({ name: "manageTimeZones", type: LaunchType.UserInitiated });
  } catch (error) {
    console.error("Failed to launch command manageTimeZones:", error);
    await showToast(Toast.Style.Failure, "Couldn't open Manage Time Zones");
  }
}

function CityItem({ city }: { city: TimeEntry }) {
  const time = formatLocalTime(city.timeZone);

  return (
    <Widget.List.Item
      id={city.id}
      title={getCityDisplayName(city)}
      icon={getFlagEmoji(city.isoCode)}
      accessories={[{ text: time, tooltip: formatLocation(city) }]}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Time"
            content={`${formatLocation(city)}: ${time}`}
            icon={Icon.CopyClipboard}
          />
          <Action title="Manage Time Zones" icon={Icon.Globe} onAction={openManageTimeZones} />
        </ActionPanel>
      }
    />
  );
}

export default function TeamTimeWidget() {
  const {
    data: cities = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(loadSavedCities, [], {
    onError: () => undefined,
  });

  useMinuteTick(revalidate);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Manage Time Zones" icon={Icon.Globe} onAction={openManageTimeZones} />
          <Action title="Reload Times" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't Load Cities" : "No Cities Yet"}
        subtitle={error ? "Reload times, or open Manage Time Zones" : "Add cities in Manage Time Zones"}
      />
      {cities.slice(0, MAX_WIDGET_ITEMS).map((city) => (
        <CityItem key={city.id} city={city} />
      ))}
    </Widget.List>
  );
}
