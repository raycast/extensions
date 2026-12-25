import { useCallback, useEffect, useMemo, useState } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBaseUrl } from "./lib/jamf";
import { searchComputers, getRecentComputers } from "./lib/api";
import { getBuildings, getDepartments, getSites, matchIds } from "./lib/locations";
import { getRecents, pushRecent, withRecent, type RecentDevice } from "./lib/recents";
import { CommonActions, type ComputerRef } from "./components/actions";
import { ComputerDetail } from "./components/computer-detail";
import { formatDate, relativeFromNow, orDash, stripNamePrefix } from "./lib/format";
import type { ComputerInventory } from "./lib/types";

const MIN_QUERY = 2;
const ALL_SITES = "";
const NS = "computers";

function toRecent(c: ComputerInventory): RecentDevice {
  const g = c.general;
  return {
    id: c.id,
    title: g?.name ?? "Computer",
    model: c.hardware?.model,
    serialNumber: c.hardware?.serialNumber,
    udid: c.udid,
    username: c.userAndLocation?.username,
    realName: c.userAndLocation?.realname ?? c.userAndLocation?.realName,
    managed: g?.remoteManagement?.managed,
    lastCheckIn: g?.lastContactTime,
    siteName: g?.site?.name,
  };
}

function fromRecent(r: RecentDevice): ComputerInventory {
  return {
    id: r.id,
    udid: r.udid,
    general: {
      name: r.title,
      lastContactTime: r.lastCheckIn,
      remoteManagement: { managed: r.managed },
      site: r.siteName ? { name: r.siteName } : undefined,
    },
    hardware: { model: r.model, serialNumber: r.serialNumber },
    userAndLocation: { username: r.username, realname: r.realName },
  };
}

export default function SearchComputers() {
  const [query, setQuery] = useState("");
  const [site, setSite] = useState<string>(ALL_SITES);
  const [recents, setRecents] = useState<RecentDevice[] | null>(null);
  const trimmed = query.trim();
  const idle = trimmed.length < MIN_QUERY;

  useEffect(() => {
    getRecents(NS).then(setRecents);
  }, []);

  const remember = useCallback((c: ComputerInventory) => {
    const item = toRecent(c);
    setRecents((prev) => withRecent(prev ?? [], item));
    void pushRecent(NS, item);
  }, []);

  // Location reference data (for building/department search + site dropdown).
  const swallow = { initialData: [] as never[], onError: () => undefined };
  const { data: buildings } = useCachedPromise(
    (_tenant: string) => getBuildings(),
    [getBaseUrl()],
    swallow,
  );
  const { data: departments } = useCachedPromise(
    (_tenant: string) => getDepartments(),
    [getBaseUrl()],
    swallow,
  );
  const { data: sites } = useCachedPromise(
    (_tenant: string) => getSites(),
    [getBaseUrl()],
    swallow,
  );
  const buildingIds = useMemo(() => matchIds(buildings, trimmed), [buildings, trimmed]);
  const departmentIds = useMemo(() => matchIds(departments, trimmed), [departments, trimmed]);

  const { data, isLoading, error } = useCachedPromise(
    async (
      _tenant: string,
      q: string,
      bIds: string[],
      dIds: string[],
    ): Promise<ComputerInventory[]> =>
      q.length >= MIN_QUERY ? searchComputers(q, { buildingIds: bIds, departmentIds: dIds }) : [],
    [getBaseUrl(), trimmed, buildingIds, departmentIds],
    { keepPreviousData: true },
  );

  const hasRecents = (recents?.length ?? 0) > 0;
  const wantCheckedIn = idle && recents !== null && !hasRecents;
  const { data: checkedIn, isLoading: ciLoading } = useCachedPromise(
    (_tenant: string) => getRecentComputers(),
    [getBaseUrl()],
    {
      execute: wantCheckedIn,
      initialData: [] as ComputerInventory[],
      onError: () => undefined,
    },
  );

  const results = (data ?? []).filter((c) => site === ALL_SITES || c.general?.site?.name === site);
  const siteSuffix = site === ALL_SITES ? "" : ` in ${site}`;
  const busy = idle ? recents === null || (wantCheckedIn && ciLoading) : isLoading;

  const row = (c: ComputerInventory) => <ComputerRow key={c.id} computer={c} onOpen={remember} />;

  return (
    <List
      isLoading={busy}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Name, serial, asset tag, user, or location…"
      searchBarAccessory={
        sites.length > 0 ? (
          <List.Dropdown tooltip="Filter by Site" value={site} onChange={setSite} storeValue>
            <List.Dropdown.Item title="All Sites" value={ALL_SITES} icon={Icon.Globe} />
            <List.Dropdown.Section title="Sites">
              {sites.map((s) => (
                <List.Dropdown.Item key={s.id} title={s.name} value={s.name} icon={Icon.Building} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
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
            icon={Icon.MagnifyingGlass}
            title="No computers found"
            description={`Nothing matched “${trimmed}”${siteSuffix}.`}
          />
        ) : (
          <List.Section title={`Computers${siteSuffix}`} subtitle={`${results.length}`}>
            {results.map(row)}
          </List.Section>
        )
      ) : hasRecents ? (
        <List.Section title="Recently Viewed" subtitle={`${recents?.length ?? 0}`}>
          {(recents ?? []).map((r) => row(fromRecent(r)))}
        </List.Section>
      ) : (checkedIn?.length ?? 0) > 0 ? (
        <List.Section title="Recently Checked In" subtitle={`${checkedIn?.length ?? 0}`}>
          {(checkedIn ?? []).map(row)}
        </List.Section>
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search Computers"
          description="Type at least 2 characters to search by name, serial, asset tag, user, building, department, or room."
        />
      )}
    </List>
  );
}

export function ComputerRow({
  computer,
  onOpen,
}: {
  computer: ComputerInventory;
  onOpen?: (c: ComputerInventory) => void;
}) {
  const g = computer.general;
  const h = computer.hardware;
  const loc = computer.userAndLocation;
  const realName = loc?.realname ?? loc?.realName;
  const userLabel = realName ?? loc?.username;
  const siteName = g?.site?.name;

  const ref: ComputerRef = {
    id: computer.id,
    name: g?.name,
    serialNumber: h?.serialNumber,
    udid: computer.udid,
    username: loc?.username,
    realName,
  };

  return (
    <List.Item
      icon={{
        source: Icon.Desktop,
        tintColor: g?.remoteManagement?.managed ? Color.Green : Color.SecondaryText,
      }}
      title={orDash(stripNamePrefix(g?.name))}
      keywords={g?.name ? [g.name] : undefined}
      subtitle={orDash(h?.model)}
      accessories={[
        {
          icon: userLabel ? Icon.Person : { source: Icon.Person, tintColor: Color.SecondaryText },
          text: userLabel
            ? { value: userLabel, color: Color.PrimaryText }
            : { value: "Unassigned", color: Color.SecondaryText },
          tooltip: loc?.username
            ? `Assigned user: ${realName ? `${realName} (${loc.username})` : loc.username}`
            : "No assigned user",
        },
        siteName ? { icon: Icon.Building, text: siteName, tooltip: `Site: ${siteName}` } : {},
        {
          text: relativeFromNow(g?.lastContactTime),
          icon: Icon.Clock,
          tooltip: `Last check-in: ${formatDate(g?.lastContactTime)}`,
        },
      ]}
      actions={
        <ActionPanel>
          <Action.Push
            title="View Details"
            icon={Icon.Sidebar}
            onPush={() => onOpen?.(computer)}
            target={<ComputerDetail initial={ref} />}
          />
          <CommonActions computer={ref} />
        </ActionPanel>
      }
    />
  );
}
