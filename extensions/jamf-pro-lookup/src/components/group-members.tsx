import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ListErrorView } from "./error-view";
import { cacheKey } from "../lib/jamf";
import { getComputerGroupMembers } from "../lib/api";
import { CommonActions, type ComputerRef } from "./actions";
import { ComputerDetail } from "./computer-detail";
import { orDash, stripNamePrefix } from "../lib/format";
import type { ClassicGroupMember, ComputerGroupSummary, PolicyScope } from "../lib/types";

const MAX_SCOPE_ACTIONS = 12;

/**
 * Cross-navigation: turn a policy/profile scope's target computer groups into
 * actions that push into the group's live membership. Returns null when there
 * are no named target groups. Meant to sit inside an ActionPanel.
 */
export function ScopeGroupActions({ scope }: { scope?: PolicyScope }) {
  const groups = (scope?.computer_groups ?? []).filter((g) => g.id != null && g.name).slice(0, MAX_SCOPE_ACTIONS);
  if (!groups.length) return null;
  return (
    <ActionPanel.Section title="Scoped Groups">
      {groups.map((g) => (
        <Action.Push
          key={String(g.id)}
          title={`Members of ${g.name}`}
          icon={Icon.TwoPeople}
          target={<GroupMembersList group={{ id: String(g.id), name: g.name ?? "", smart: false }} />}
        />
      ))}
    </ActionPanel.Section>
  );
}

/** Member computers of a group, filterable by name or serial. */
export function GroupMembersList({ group }: { group: ComputerGroupSummary }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (_key: string, arg: string) => getComputerGroupMembers(arg),
    [cacheKey("getComputerGroupMembers"), group.id],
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
        <List.EmptyView icon={Icon.Desktop} title="No member computers" />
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

function MemberRow({ member }: { member: ClassicGroupMember }) {
  const userLabel = member.realName ?? member.username;
  const ref: ComputerRef = {
    id: String(member.id ?? ""),
    name: member.name,
    serialNumber: member.serial_number,
    username: member.username,
    realName: member.realName,
  };
  return (
    <List.Item
      icon={Icon.Desktop}
      title={orDash(stripNamePrefix(member.name))}
      subtitle={orDash(member.serial_number)}
      keywords={[member.name ?? "", member.serial_number ?? "", member.username ?? ""].filter(Boolean)}
      accessories={[
        {
          icon: userLabel ? Icon.Person : { source: Icon.Person, tintColor: Color.SecondaryText },
          text: userLabel
            ? { value: userLabel, color: Color.PrimaryText }
            : { value: member.userLookupFailed ? "Unknown" : "Unassigned", color: Color.SecondaryText },
          tooltip: member.username
            ? `Assigned user: ${member.realName ? `${member.realName} (${member.username})` : member.username}`
            : member.userLookupFailed
              ? "Couldn't load the assigned user"
              : "No assigned user",
        },
      ]}
      actions={
        <ActionPanel>
          <Action.Push title="View Details" icon={Icon.Sidebar} target={<ComputerDetail initial={ref} />} />
          <CommonActions computer={ref} />
        </ActionPanel>
      }
    />
  );
}
