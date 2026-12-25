import { useCallback, useEffect, useState } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBaseUrl } from "./lib/jamf";
import { searchMobileDevices, getRecentMobileDevices, mobileDeviceId } from "./lib/api";
import { getRecents, pushRecent, withRecent, type RecentDevice } from "./lib/recents";
import { MobileCommonActions, type MobileRef } from "./components/actions";
import { MobileDeviceDetail } from "./components/mobile-detail";
import { formatDate, relativeFromNow, orDash, stripNamePrefix } from "./lib/format";
import type { MobileDeviceInventory } from "./lib/types";

const MIN_QUERY = 2;
const NS = "mobile";

/** Best-guess icon from device type / model. */
function deviceIcon(device: MobileDeviceInventory): Icon {
  const type = (device.deviceType ?? "").toLowerCase();
  const model = (device.hardware?.model ?? "").toLowerCase();
  if (type === "tvos" || model.includes("apple tv")) return Icon.Monitor;
  if (type === "watchos" || model.includes("watch")) return Icon.Clock;
  return Icon.Mobile;
}

function toRecent(d: MobileDeviceInventory): RecentDevice {
  const g = d.general;
  return {
    id: mobileDeviceId(d),
    title: g?.displayName ?? "Mobile Device",
    model: d.hardware?.model,
    serialNumber: d.hardware?.serialNumber,
    udid: g?.udid,
    username: d.userAndLocation?.username,
    realName: d.userAndLocation?.realName,
    managed: g?.managed,
    lastCheckIn: g?.lastInventoryUpdateDate,
    osVersion: g?.osVersion,
    deviceType: d.deviceType,
  };
}

function fromRecent(r: RecentDevice): MobileDeviceInventory {
  return {
    mobileDeviceId: r.id,
    deviceType: r.deviceType,
    general: {
      displayName: r.title,
      udid: r.udid,
      managed: r.managed,
      osVersion: r.osVersion,
      lastInventoryUpdateDate: r.lastCheckIn,
    },
    hardware: { model: r.model, serialNumber: r.serialNumber },
    userAndLocation: { username: r.username, realName: r.realName },
  };
}

export default function SearchMobileDevices() {
  const [query, setQuery] = useState("");
  const [recents, setRecents] = useState<RecentDevice[] | null>(null);
  const trimmed = query.trim();
  const idle = trimmed.length < MIN_QUERY;

  useEffect(() => {
    getRecents(NS).then(setRecents);
  }, []);

  const remember = useCallback((d: MobileDeviceInventory) => {
    const item = toRecent(d);
    setRecents((prev) => withRecent(prev ?? [], item));
    void pushRecent(NS, item);
  }, []);

  const { data, isLoading, error } = useCachedPromise(
    async (_tenant: string, q: string): Promise<MobileDeviceInventory[]> =>
      q.length >= MIN_QUERY ? searchMobileDevices(q) : [],
    [getBaseUrl(), trimmed],
    { keepPreviousData: true },
  );

  const hasRecents = (recents?.length ?? 0) > 0;
  const wantCheckedIn = idle && recents !== null && !hasRecents;
  const { data: checkedIn, isLoading: ciLoading } = useCachedPromise(
    (_tenant: string) => getRecentMobileDevices(),
    [getBaseUrl()],
    {
      execute: wantCheckedIn,
      initialData: [] as MobileDeviceInventory[],
      onError: () => undefined,
    },
  );

  const results = data ?? [];
  const busy = idle ? recents === null || (wantCheckedIn && ciLoading) : isLoading;

  const row = (d: MobileDeviceInventory) => (
    <MobileRow key={mobileDeviceId(d)} device={d} onOpen={remember} />
  );

  return (
    <List
      isLoading={busy}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Name, serial, asset tag, UDID, or user…"
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Search failed"
          description={error.message}
        />
      ) : !idle ? (
        results.length === 0 && !isLoading ? (
          <List.EmptyView
            icon={Icon.Mobile}
            title="No mobile devices found"
            description={`Nothing matched “${trimmed}”.`}
          />
        ) : (
          <List.Section title="Mobile Devices" subtitle={`${results.length}`}>
            {results.map(row)}
          </List.Section>
        )
      ) : hasRecents ? (
        <List.Section title="Recently Viewed" subtitle={`${recents?.length ?? 0}`}>
          {(recents ?? []).map((r) => row(fromRecent(r)))}
        </List.Section>
      ) : (checkedIn?.length ?? 0) > 0 ? (
        <List.Section title="Recently Inventoried" subtitle={`${checkedIn?.length ?? 0}`}>
          {(checkedIn ?? []).map(row)}
        </List.Section>
      ) : (
        <List.EmptyView
          icon={Icon.Mobile}
          title="Search Mobile Devices"
          description="Type at least 2 characters to search by name, serial, asset tag, UDID, or username."
        />
      )}
    </List>
  );
}

export function MobileRow({
  device,
  onOpen,
}: {
  device: MobileDeviceInventory;
  onOpen?: (d: MobileDeviceInventory) => void;
}) {
  const g = device.general;
  const h = device.hardware;
  const loc = device.userAndLocation;
  const userLabel = loc?.realName ?? loc?.username;

  const ref: MobileRef = {
    id: mobileDeviceId(device),
    name: g?.displayName,
    serialNumber: h?.serialNumber,
    udid: g?.udid,
    username: loc?.username,
  };

  return (
    <List.Item
      icon={{
        source: deviceIcon(device),
        tintColor: g?.managed ? Color.Green : Color.SecondaryText,
      }}
      title={orDash(stripNamePrefix(g?.displayName))}
      keywords={g?.displayName ? [g.displayName] : undefined}
      subtitle={orDash(h?.model)}
      accessories={[
        {
          icon: userLabel ? Icon.Person : { source: Icon.Person, tintColor: Color.SecondaryText },
          text: userLabel
            ? { value: userLabel, color: Color.PrimaryText }
            : { value: "Unassigned", color: Color.SecondaryText },
          tooltip: loc?.username ? `Assigned user: ${loc.username}` : "No assigned user",
        },
        g?.osVersion ? { text: g.osVersion, tooltip: "OS version" } : {},
        {
          text: relativeFromNow(g?.lastInventoryUpdateDate),
          icon: Icon.Clock,
          tooltip: `Last inventory: ${formatDate(g?.lastInventoryUpdateDate)}`,
        },
      ]}
      actions={
        <ActionPanel>
          <Action.Push
            title="View Details"
            icon={Icon.Sidebar}
            onPush={() => onOpen?.(device)}
            target={<MobileDeviceDetail initial={ref} />}
          />
          <MobileCommonActions device={ref} />
        </ActionPanel>
      }
    />
  );
}
