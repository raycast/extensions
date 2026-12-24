import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { computerGroupConsoleUrl } from "../lib/api";
import { GroupMembersList } from "./group-members";
import type { InventoryConfigurationProfile, InventoryGroupMembership } from "../lib/types";

/**
 * Filterable list of a computer's configuration profiles, split by Jamf's
 * `removable` flag into Not Removable and Removable sections. The search bar
 * filters by name and identifier.
 */
export function ProfilesList({
  computerName,
  profiles,
}: {
  computerName: string;
  profiles: InventoryConfigurationProfile[];
}) {
  const locked = profiles.filter((p) => !p.removable);
  const removable = profiles.filter((p) => p.removable);

  const item = (p: InventoryConfigurationProfile, i: number) => (
    <List.Item
      key={p.id ?? `${p.displayName}-${i}`}
      icon={Icon.Document}
      title={p.displayName ?? "Untitled Profile"}
      subtitle={p.profileIdentifier}
      keywords={[p.profileIdentifier ?? "", p.id ?? ""].filter(Boolean)}
      accessories={[
        {
          tag: {
            value: p.removable ? "Removable" : "Not Removable",
            color: p.removable ? Color.Orange : Color.Green,
          },
        },
      ]}
      actions={
        <ActionPanel>
          {p.displayName ? (
            <Action.CopyToClipboard
              title="Copy Profile Name"
              content={p.displayName}
              icon={Icon.Document}
            />
          ) : null}
          {p.profileIdentifier ? (
            <Action.CopyToClipboard
              title="Copy Profile Identifier"
              content={p.profileIdentifier}
              icon={Icon.Fingerprint}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );

  return (
    <List
      navigationTitle={`Configuration Profiles on ${computerName}`}
      searchBarPlaceholder="Filter profiles by name or identifier…"
    >
      <List.EmptyView icon={Icon.Document} title="No configuration profiles" />
      {locked.length ? (
        <List.Section title="Not Removable" subtitle={`${locked.length}`}>
          {locked.map(item)}
        </List.Section>
      ) : null}
      {removable.length ? (
        <List.Section title="Removable" subtitle={`${removable.length}`}>
          {removable.map(item)}
        </List.Section>
      ) : null}
    </List>
  );
}

/**
 * Filterable list of a computer's group memberships, split into Smart and
 * Static sections. Each group links out to its record in the console.
 */
export function GroupsList({
  computerName,
  groups,
}: {
  computerName: string;
  groups: InventoryGroupMembership[];
}) {
  const smart = groups.filter((g) => g.smartGroup);
  const staticGroups = groups.filter((g) => !g.smartGroup);

  const item = (g: InventoryGroupMembership, i: number) => (
    <List.Item
      key={g.groupId ?? `${g.groupName}-${i}`}
      icon={g.smartGroup ? Icon.Cog : Icon.TwoPeople}
      title={g.groupName ?? "Unnamed Group"}
      keywords={[g.groupId ?? ""].filter(Boolean)}
      accessories={[
        {
          tag: {
            value: g.smartGroup ? "Smart" : "Static",
            color: g.smartGroup ? Color.Blue : Color.SecondaryText,
          },
        },
      ]}
      actions={
        <ActionPanel>
          {g.groupId ? (
            <Action.Push
              title="View Members"
              icon={Icon.Sidebar}
              target={
                <GroupMembersList
                  group={{
                    id: String(g.groupId),
                    name: g.groupName ?? "",
                    smart: !!g.smartGroup,
                  }}
                />
              }
            />
          ) : null}
          {g.groupId ? (
            <Action.OpenInBrowser
              title="Open Group in Jamf Pro"
              url={computerGroupConsoleUrl(g.groupId, !!g.smartGroup)}
              icon={Icon.Globe}
              shortcut={{ modifiers: ["cmd"], key: "return" }}
            />
          ) : null}
          {g.groupName ? (
            <Action.CopyToClipboard
              title="Copy Group Name"
              content={g.groupName}
              icon={Icon.TwoPeople}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );

  return (
    <List
      navigationTitle={`Group Memberships of ${computerName}`}
      searchBarPlaceholder="Filter groups by name…"
    >
      <List.EmptyView icon={Icon.TwoPeople} title="No group memberships" />
      {smart.length ? (
        <List.Section title="Smart Groups" subtitle={`${smart.length}`}>
          {smart.map(item)}
        </List.Section>
      ) : null}
      {staticGroups.length ? (
        <List.Section title="Static Groups" subtitle={`${staticGroups.length}`}>
          {staticGroups.map(item)}
        </List.Section>
      ) : null}
    </List>
  );
}
