import { ActionPanel, LaunchProps, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useCallback, useMemo, useState } from "react";
import { OpenNetfoxAction, RefreshAction } from "./components/actions";
import { DeviceItem } from "./components/device-item";
import { FailureView, NotesSection, RememberedSection } from "./components/states";
import { Device } from "./lib/documents";
import { askForView, DEVICES } from "./lib/netfox";
import { deviceFields, matches } from "./lib/search";
import { useAnswer } from "./lib/use-answer";

const FILTERS: Record<string, { title: string; keeps: (device: Device) => boolean }> = {
  all: { title: "All Devices", keeps: () => true },
  online: { title: "Online", keeps: (device) => device.online },
  risk: { title: "At Risk", keeps: (device) => device.risk === "high" || device.risk === "medium" },
  notScanned: { title: "Not Scanned", keeps: (device) => device.risk === null },
};

const load = () => askForView(DEVICES);

export default function Command(props: LaunchProps<{ launchContext?: { search?: unknown } }>) {
  // from the menu bar, or from any link: words to search for, and nothing else
  const asked = props.launchContext?.search;
  const [search, setSearch] = useState(typeof asked === "string" ? asked.slice(0, 100) : "");
  const [filter, setFilter] = useState("all");
  const [showsPane, setShowsPane] = useCachedState("shows-pane", true);
  const togglePane = useCallback(() => setShowsPane((shown) => !shown), [setShowsPane]);
  const { answer, failure, now, isLoading, reload } = useAnswer(load);

  const { online, offline } = useMemo(() => {
    const shown = (answer?.devices ?? []).filter(
      (device) => (FILTERS[filter] ?? FILTERS.all).keeps(device) && matches(deviceFields(device), search),
    );
    return {
      online: shown.filter((device) => device.online),
      offline: shown.filter((device) => !device.online).sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0)),
    };
  }, [answer, filter, search]);
  const found = online.length + offline.length > 0;

  const section = (title: string, devices: Device[]) =>
    answer &&
    devices.length > 0 && (
      <List.Section title={title} subtitle={String(devices.length)}>
        {devices.map((device, index) => (
          <DeviceItem
            key={`${device.mac ?? device.ipv4 ?? device.name}-${index}`}
            device={device}
            now={now}
            isOld={failure !== null}
            showsPane={showsPane}
            onTogglePane={togglePane}
            onRefresh={reload}
          />
        ))}
      </List.Section>
    );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showsPane && (found || (!!answer && !!failure))}
      searchBarPlaceholder="Search by name, IP, MAC, maker or kind"
      searchText={search}
      onSearchTextChange={setSearch}
      filtering={false}
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={setFilter}>
          {Object.entries(FILTERS).map(([value, { title }]) => (
            <List.Dropdown.Item key={value} title={title} value={value} />
          ))}
        </List.Dropdown>
      }
    >
      {!answer && failure && <FailureView failure={failure} onRefresh={reload} />}
      {answer && !found && !failure && (
        <List.EmptyView
          title={answer.devices.length === 0 ? "Netfox Knows No Devices Yet" : "No Device Matches"}
          description={
            answer.devices.length === 0
              ? "It lists them as it finds them on your network."
              : "Try part of a name, an address or a maker."
          }
          actions={
            <ActionPanel>
              <OpenNetfoxAction />
              <RefreshAction onRefresh={reload} />
            </ActionPanel>
          }
        />
      )}
      {answer && failure && <RememberedSection failure={failure} asOf={answer.asOf} onRefresh={reload} />}
      {answer && found && (
        <>
          {section(failure ? "Online Then" : "Online", online)}
          {section("Offline", offline)}
          <NotesSection answer={answer} onRefresh={reload} />
        </>
      )}
    </List>
  );
}
