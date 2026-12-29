import { ActionPanel, Icon, launchCommand, LaunchType, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useCallback, useState } from "react";
import { OpenNetfoxAction, RefreshAction } from "./components/actions";
import { DeviceItem } from "./components/device-item";
import { FailureView, NotesSection, RememberedSection } from "./components/states";
import { Device } from "./lib/documents";
import { byArrival, lookAt, newSince, storedLook, tryToKeepLook } from "./lib/looks";
import { askForView, DEVICES, store } from "./lib/netfox";
import { deviceFields, matches } from "./lib/search";
import { dateTime } from "./lib/text";
import { useAnswer } from "./lib/use-answer";

/** How many of the devices already seen are listed below the new ones. */
const EARLIER = 20;

/** The devices, and since when they are new. Only a fresh answer is a look: an old one has no news. */
async function loadNew() {
  const outcome = await askForView(DEVICES);
  if (!outcome.answer) return { ...outcome, since: null };
  const { asOf, demoMode } = outcome.answer;
  const previous = await storedLook(store, demoMode);
  if (outcome.failure) return { ...outcome, since: previous?.since ?? asOf };
  const look = await tryToKeepLook(store, demoMode, lookAt(previous, asOf));
  // the count in the menu bar goes with it; it fails when the person does not use that command
  await launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
  return { ...outcome, since: look.since };
}

export default function Command() {
  const [showsPane, setShowsPane] = useCachedState("shows-pane", true);
  const togglePane = useCallback(() => setShowsPane((shown) => !shown), [setShowsPane]);
  const [search, setSearch] = useState("");
  const { data, answer, failure, now, isLoading, reload } = useAnswer(loadNew);
  const since = data?.since ?? null;
  // the same bar before the answer and after: what is typed while Netfox answers filters what it says
  const bar = {
    isLoading,
    searchBarPlaceholder: "Search the latest devices",
    filtering: false,
    onSearchTextChange: setSearch,
  };

  if (!answer || since === null) {
    return <List {...bar}>{failure && <FailureView failure={failure} onRefresh={reload} />}</List>;
  }

  const fresh = newSince(answer.devices, since);
  const earlier = byArrival(answer.devices)
    .filter((device) => !fresh.includes(device))
    .slice(0, EARLIER);
  const found = (device: Device) => matches(deviceFields(device), search);
  // nothing can be new at the first look: what is new is counted from it
  const isFirstLook = since >= answer.asOf;
  const item = (device: Device, index: number) => (
    <DeviceItem
      key={`${device.mac ?? device.ipv4 ?? device.name}-${index}`}
      device={device}
      now={now}
      isOld={failure !== null}
      accessory="joined"
      showsPane={showsPane}
      onTogglePane={togglePane}
      onRefresh={reload}
    />
  );
  return (
    <List {...bar} isShowingDetail={showsPane}>
      {failure && <RememberedSection failure={failure} asOf={answer.asOf} onRefresh={reload} />}
      <List.Section title={`New Since ${dateTime(since)}`} subtitle={String(fresh.length)}>
        {fresh.filter(found).map(item)}
        {fresh.length === 0 && (
          <List.Item
            icon={Icon.CheckCircle}
            title={isFirstLook ? "Watching From Now On" : "Nothing New"}
            detail={
              <List.Item.Detail
                markdown={
                  isFirstLook
                    ? "## Watching from now on\n\nThis is your first look. A device that joins after it is listed here the next time, and counted in the menu bar if you turn that command on."
                    : "## Nothing new\n\nNo device has joined since you last looked."
                }
              />
            }
            actions={
              <ActionPanel>
                <OpenNetfoxAction />
                <RefreshAction onRefresh={reload} />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
      {earlier.length > 0 && (
        <List.Section title="Joined Earlier" subtitle="Latest first">
          {earlier.filter(found).map(item)}
        </List.Section>
      )}
      <NotesSection answer={answer} onRefresh={reload} />
    </List>
  );
}
