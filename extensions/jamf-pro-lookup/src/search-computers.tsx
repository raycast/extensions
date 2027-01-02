import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { ListErrorView } from "./components/error-view";
import { cacheKey } from "./lib/jamf";
import { searchComputers, getRecentComputers, MAX_LOCATION_IDS, SITE_SCAN_LIMIT } from "./lib/api";
import { EMPTY_LOCATIONS, getLocations, idNameMap, matchIds } from "./lib/locations";
import { useRecents, type RecentDevice } from "./lib/recents";
import { CommonActions, type ComputerRef } from "./components/actions";
import { ComputerDetail } from "./components/computer-detail";
import { formatDate, relativeFromNow, orDash, stripNamePrefix } from "./lib/format";
import type { ComputerInventory } from "./lib/types";

const MIN_QUERY = 2;
const ALL_SITES = "";
const NS = "computers";

/** "the building “A”", "the departments “A”, “B” and 2 more", or undefined when none matched. */
function describeMatches(kind: string, names: string[]): string | undefined {
  if (!names.length) return undefined;
  const shown = names
    .slice(0, 2)
    .map((n) => `“${n}”`)
    .join(", ");
  const more = names.length > 2 ? ` and ${names.length - 2} more` : "";
  return `the ${kind}${names.length > 1 ? "s" : ""} ${shown}${more}`;
}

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
    buildingId: c.userAndLocation?.buildingId,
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
    },
    hardware: { model: r.model, serialNumber: r.serialNumber },
    userAndLocation: { username: r.username, realname: r.realName, buildingId: r.buildingId },
  };
}

export default function SearchComputers() {
  const [query, setQuery] = useState("");
  const [site, setSite] = useState<string>(ALL_SITES);
  const { recents, remember: rememberRecent } = useRecents(NS);
  const trimmed = query.trim();
  const idle = trimmed.length < MIN_QUERY;

  const remember = useCallback((c: ComputerInventory) => rememberRecent(toRecent(c)), [rememberRecent]);

  // Location reference data (for building/department search + site dropdown).
  // Searching still works without it, so failures get one toast, not an error.
  // A failed part keeps its last good list instead of emptying the cache.
  const lastLocations = useRef(EMPTY_LOCATIONS);
  const { data: locations, isLoading: locationsLoading } = useCachedPromise(
    (_key: string) => getLocations(lastLocations.current),
    [cacheKey("getLocations")],
    {
      initialData: EMPTY_LOCATIONS,
    },
  );
  useEffect(() => {
    lastLocations.current = locations;
  }, [locations]);
  const buildings = locations.buildings;
  const departments = locations.departments;
  const sites = locations.sites;
  const locationError = locations.error;
  // Only toast after a fresh load, not for an error replayed from the cache.
  useEffect(() => {
    if (locationError && !locationsLoading) {
      void showFailureToast(new Error(locationError), { title: "Some location data couldn't load" });
    }
  }, [locationError, locationsLoading]);
  const buildingIds = useMemo(() => matchIds(buildings, trimmed), [buildings, trimmed]);
  const departmentIds = useMemo(() => matchIds(departments, trimmed), [departments, trimmed]);
  const buildingNames = useMemo(() => idNameMap(buildings), [buildings]);
  const departmentNames = useMemo(() => idNameMap(departments), [departments]);

  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (_key: string, q: string, bIds: string[], dIds: string[], siteName: string) => ({
      // Tagged with what was searched, so results are never shown under another query or site.
      q,
      site: siteName,
      ...(q.length >= MIN_QUERY
        ? await searchComputers(q, { buildingIds: bIds, departmentIds: dIds, siteName: siteName || undefined })
        : { items: [], capped: false, scanIncomplete: false }),
    }),
    [cacheKey("searchComputers"), trimmed, buildingIds, departmentIds, site],
    { keepPreviousData: true },
  );

  const hasRecents = (recents?.length ?? 0) > 0;
  const wantCheckedIn = idle && recents !== null && !hasRecents;
  const {
    data: checkedIn,
    isLoading: ciLoading,
    error: ciError,
    revalidate: retryCheckedIn,
  } = useCachedPromise((_key: string) => getRecentComputers(), [cacheKey("getRecentComputers")], {
    execute: wantCheckedIn,
    initialData: [] as ComputerInventory[],
    onError: () => undefined,
  });

  // While typing, the previous query's rows stay until new ones arrive (same
  // site only). An empty or "no match" state is only trusted for this query.
  const sameSite = data?.site === site;
  const fresh = sameSite && data?.q === trimmed;
  const searching = isLoading || !fresh;
  const results = sameSite ? (data?.items ?? []) : [];
  const capped = data?.capped ?? false;
  const scanIncomplete = data?.scanIncomplete ?? false;
  const scanned = SITE_SCAN_LIMIT.toLocaleString();
  const siteSuffix = site === ALL_SITES ? "" : ` in ${site}`;
  // A query that names a building or department with no computers in it says
  // so, so an empty result reads as missing data rather than a broken search.
  const matchedLocations = [
    describeMatches("building", buildingIds.map((id) => buildingNames.get(id) ?? "").filter(Boolean)),
    describeMatches("department", departmentIds.map((id) => departmentNames.get(id) ?? "").filter(Boolean)),
  ].filter(Boolean);
  const tooManyLocations = buildingIds.length > MAX_LOCATION_IDS || departmentIds.length > MAX_LOCATION_IDS;
  const locationHint = !matchedLocations.length
    ? undefined
    : tooManyLocations
      ? `Matches ${matchedLocations.join(" and ")}; only the first ${MAX_LOCATION_IDS} of each were searched. Try a more specific search.`
      : `Matches ${matchedLocations.join(" and ")}, but no computers${siteSuffix} are assigned there.`;
  const busy = idle ? recents === null || (wantCheckedIn && ciLoading) : searching;

  const row = (c: ComputerInventory) => (
    <ComputerRow key={c.id} computer={c} buildingNames={buildingNames} onOpen={remember} />
  );

  return (
    <List
      isLoading={busy}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Name, serial, asset tag, user, or location…"
      searchBarAccessory={
        // Shown while a site is selected even if the list failed to load, so
        // a remembered site filter can always be cleared.
        sites.length > 0 || site !== ALL_SITES ? (
          <List.Dropdown tooltip="Filter by Site" value={site} onChange={setSite} storeValue>
            <List.Dropdown.Item title="All Sites" value={ALL_SITES} icon={Icon.Globe} />
            <List.Dropdown.Section title="Sites">
              {sites.map((s) => (
                <List.Dropdown.Item key={s.id} title={s.name} value={s.name} icon={Icon.Building} />
              ))}
              {site !== ALL_SITES && !sites.some((s) => s.name === site) ? (
                <List.Dropdown.Item title={site} value={site} icon={Icon.Building} />
              ) : null}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {error ? (
        <ListErrorView title="Search failed" error={error} onRetry={revalidate} />
      ) : !idle ? (
        results.length === 0 && searching ? (
          // With text in the search bar Raycast would show "No Results" while loading.
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="Searching…"
            description={site === ALL_SITES ? undefined : `Checking computers in ${site}, which can take a moment.`}
          />
        ) : results.length === 0 ? (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No computers found"
            description={
              scanIncomplete
                ? `Nothing matched “${trimmed}”${siteSuffix} in the first ${scanned} computers checked. Try a more specific search.`
                : (locationHint ?? `Nothing matched “${trimmed}”${siteSuffix}.`)
            }
          />
        ) : (
          <List.Section
            title={`Computers${siteSuffix}`}
            subtitle={
              capped
                ? `First ${results.length} — refine your search for more`
                : scanIncomplete
                  ? `${results.length} found in the first ${scanned} checked`
                  : `${results.length}`
            }
          >
            {results.map(row)}
          </List.Section>
        )
      ) : hasRecents ? (
        <List.Section title="Recently Viewed" subtitle={`${recents?.length ?? 0}`}>
          {(recents ?? []).map((r) => row(fromRecent(r)))}
        </List.Section>
      ) : ciError ? (
        <ListErrorView title="Couldn't load recently checked-in Macs" error={ciError} onRetry={retryCheckedIn} />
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

/**
 * One computer in a list. The row shows the building rather than the site:
 * many tenants use buildings without sites, and the Site filter covers sites.
 */
export function ComputerRow({
  computer,
  buildingNames,
  onOpen,
}: {
  computer: ComputerInventory;
  /** Building id → name; without it, or for an unknown id, no building is shown. */
  buildingNames?: Map<string, string>;
  onOpen?: (c: ComputerInventory) => void;
}) {
  const g = computer.general;
  const h = computer.hardware;
  const loc = computer.userAndLocation;
  const realName = loc?.realname ?? loc?.realName;
  const userLabel = realName ?? loc?.username;
  const buildingId = loc?.buildingId;
  const buildingName = buildingId ? buildingNames?.get(String(buildingId)) : undefined;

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
        ...(buildingName ? [{ icon: Icon.Building, text: buildingName, tooltip: `Building: ${buildingName}` }] : []),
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
