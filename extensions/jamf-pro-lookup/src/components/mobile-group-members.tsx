import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBaseUrl } from "../lib/jamf";
import { getMobileDeviceGroupMembers } from "../lib/api";
import { MobileCommonActions, type MobileRef } from "./actions";
import { MobileDeviceDetail } from "./mobile-detail";
import { orDash, stripNamePrefix } from "../lib/format";
import type { ClassicMobileGroupMember, ComputerGroupSummary } from "../lib/types";

/** Member devices of a mobile device group, filterable by name or serial. */
export function MobileGroupMembersList({ group }: { group: ComputerGroupSummary }) {
  const { data, isLoading, error } = useCachedPromise(
    (_tenant: string, arg: string) => getMobileDeviceGroupMembers(arg),
    [getBaseUrl(), group.id],
  );
  const members = data ?? [];

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Members of ${group.name}`}
      searchBarPlaceholder="Filter members by name or serial…"
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Failed to load members"
          description={error.message}
        />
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
          <Action.Push
            title="View Details"
            icon={Icon.Sidebar}
            target={<MobileDeviceDetail initial={ref} />}
          />
          <MobileCommonActions device={ref} />
        </ActionPanel>
      }
    />
  );
}
