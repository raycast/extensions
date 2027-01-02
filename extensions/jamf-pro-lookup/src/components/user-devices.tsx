import { Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { cacheKey } from "../lib/jamf";
import { getComputersForUser, getMobileDevicesForUser, mobileDeviceId } from "../lib/api";
import { getBuildings, idNameMap } from "../lib/locations";
import { ComputerRow } from "../search-computers";
import { MobileRow } from "../search-mobile-devices";
import { ListErrorItem, ListErrorView } from "./error-view";

/** A user's assigned computers and mobile devices, from live inventory. */
export function UserDevices({ username }: { username: string }) {
  const swallow = { onError: () => undefined };
  const {
    data: computers,
    isLoading: cLoading,
    error: cError,
    revalidate: retryComputers,
  } = useCachedPromise(
    (_key: string, arg: string) => getComputersForUser(arg),
    [cacheKey("getComputersForUser"), username],
    swallow,
  );
  const {
    data: mobiles,
    isLoading: mLoading,
    error: mError,
    revalidate: retryMobiles,
  } = useCachedPromise(
    (_key: string, arg: string) => getMobileDevicesForUser(arg),
    [cacheKey("getMobileDevicesForUser"), username],
    swallow,
  );

  // Building names for the rows; without them the rows just leave the building out.
  const { data: buildings } = useCachedPromise((_key: string) => getBuildings(), [cacheKey("getBuildings")], {
    initialData: [] as never[],
    onError: () => undefined,
  });
  const buildingNames = idNameMap(buildings);

  const comps = computers ?? [];
  const mobs = mobiles ?? [];
  const isLoading = cLoading || mLoading;
  const realName = comps[0]?.userAndLocation?.realname ?? mobs[0]?.userAndLocation?.realName;
  const title = realName ? `${realName} (${username})` : username;
  const retryAll = () => {
    retryComputers();
    retryMobiles();
  };

  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder="Filter devices…">
      {!isLoading && comps.length === 0 && mobs.length === 0 && (cError || mError) ? (
        <ListErrorView title="Failed to load devices" error={(cError ?? mError) as Error} onRetry={retryAll} />
      ) : !isLoading && comps.length === 0 && mobs.length === 0 ? (
        <List.EmptyView
          icon={Icon.Devices}
          title="No devices assigned"
          description={`Nothing is assigned to ${username}.`}
        />
      ) : (
        <>
          {/* One lookup can fail while the other succeeds; say so instead of hiding it. */}
          {cError || mError ? (
            <List.Section title="Errors">
              {cError ? (
                <ListErrorItem title="Couldn't load computers" error={cError} onRetry={retryComputers} />
              ) : null}
              {mError ? (
                <ListErrorItem title="Couldn't load mobile devices" error={mError} onRetry={retryMobiles} />
              ) : null}
            </List.Section>
          ) : null}
          {comps.length > 0 && (
            <List.Section title="Computers" subtitle={`${comps.length}`}>
              {comps.map((c) => (
                <ComputerRow key={c.id} computer={c} buildingNames={buildingNames} />
              ))}
            </List.Section>
          )}
          {mobs.length > 0 && (
            <List.Section title="Mobile Devices" subtitle={`${mobs.length}`}>
              {mobs.map((d) => (
                <MobileRow key={mobileDeviceId(d)} device={d} />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
