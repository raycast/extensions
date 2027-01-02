import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ListErrorView } from "./error-view";
import { cacheKey } from "../lib/jamf";
import { getMobileDeviceGroupMembers } from "../lib/api";
import { MobileCommonActions, type MobileRef } from "./actions";
import { MobileDeviceDetail } from "./mobile-detail";
import { orDash, stripNamePrefix } from "../lib/format";
import type { ClassicMobileGroupMember, ComputerGroupSummary } from "../lib/types";

/** Member devices of a mobile device group, filterable by name or serial. */
export function MobileGroupMembersList({ group }: { group: ComputerGroupSummary }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (_key: string, arg: string) => getMobileDeviceGroupMembers(arg),
    [cacheKey("getMobileDeviceGroupMembers"), group.id],
  );
  const members = data ?? [];

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Members of ${group.name}`}
      searchBarPlaceholder="Filter members by name or serial…"
    >
      {error ? (
        <ListErrorView title="Failed to load members" error={error} onRetry={revalidate} />
      ) : !isLoading && members.length === 0 ? (
        <List.EmptyView icon={Icon.Mobile} title="No member devices" />
      ) : (
        <List.Section title="Members" subtitle={`${members.length}`}>
          {members.map((m) => (
            <MemberRow key={String(m.id)} member={m} />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function MemberRow({ member }: { member: ClassicMobileGroupMember }) {
  const ref: MobileRef = {
    id: String(member.id ?? ""),
    name: member.name,
    serialNumber: member.serial_number,
    udid: member.udid,
  };
  return (
    <List.Item
      icon={Icon.Mobile}
      title={orDash(stripNamePrefix(member.name))}
      subtitle={orDash(member.serial_number)}
      keywords={[member.name ?? "", member.serial_number ?? ""].filter(Boolean)}
      actions={
        <ActionPanel>
          <Action.Push title="View Details" icon={Icon.Sidebar} target={<MobileDeviceDetail initial={ref} />} />
          <MobileCommonActions device={ref} />
        </ActionPanel>
      }
    />
  );
}
