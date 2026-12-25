import { Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBaseUrl } from "../lib/jamf";
import { getComputersForUser, getMobileDevicesForUser, mobileDeviceId } from "../lib/api";
import { ComputerRow } from "../search-computers";
import { MobileRow } from "../search-mobile-devices";

/** A user's assigned computers and mobile devices, from live inventory. */
export function UserDevices({ username }: { username: string }) {
  const swallow = { onError: () => undefined };
  const {
    data: computers,
    isLoading: cLoading,
    error: cError,
  } = useCachedPromise(
    (_tenant: string, arg: string) => getComputersForUser(arg),
    [getBaseUrl(), username],
    swallow,
  );
  const {
    data: mobiles,
    isLoading: mLoading,
    error: mError,
  } = useCachedPromise(
    (_tenant: string, arg: string) => getMobileDevicesForUser(arg),
    [getBaseUrl(), username],
    swallow,
  );

  const comps = computers ?? [];
  const mobs = mobiles ?? [];
  const isLoading = cLoading || mLoading;
  const realName = comps[0]?.userAndLocation?.realname ?? mobs[0]?.userAndLocation?.realName;
  const title = realName ? `${realName} (${username})` : username;

  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder="Filter devices…">
      {!isLoading && comps.length === 0 && mobs.length === 0 && (cError || mError) ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Failed to load devices"
          description={(cError ?? mError)?.message}
        />
      ) : !isLoading && comps.length === 0 && mobs.length === 0 ? (
        <List.EmptyView
          icon={Icon.Devices}
          title="No devices assigned"
          description={`Nothing is assigned to ${username}.`}
        />
      ) : (
        <>
          {comps.length > 0 && (
            <List.Section title="Computers" subtitle={`${comps.length}`}>
              {comps.map((c) => (
                <ComputerRow key={c.id} computer={c} />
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
