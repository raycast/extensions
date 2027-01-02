import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ListErrorView } from "./components/error-view";
import { cacheKey } from "./lib/jamf";
import { getMobileDeviceGroups, mobileDeviceGroupConsoleUrl } from "./lib/api";
import { MobileGroupMembersList } from "./components/mobile-group-members";
import type { ComputerGroupSummary } from "./lib/types";

export default function BrowseMobileDeviceGroups() {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (_key: string) => getMobileDeviceGroups(),
    [cacheKey("getMobileDeviceGroups")],
  );
  const groups = data ?? [];
  const smart = groups.filter((g) => g.smart);
  const staticGroups = groups.filter((g) => !g.smart);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter mobile device groups by name…">
      {error ? (
        <ListErrorView title="Failed to load groups" error={error} onRetry={revalidate} />
      ) : !isLoading && groups.length === 0 ? (
        <List.EmptyView
          icon={Icon.TwoPeople}
          title="No mobile device groups"
          description="The API Role may be missing Read Smart/Static Mobile Device Groups."
        />
      ) : (
        <>
          {smart.length > 0 && (
            <List.Section title="Smart Groups" subtitle={`${smart.length}`}>
              {smart.map((g) => (
                <GroupRow key={`s-${g.id}`} group={g} />
              ))}
            </List.Section>
          )}
          {staticGroups.length > 0 && (
            <List.Section title="Static Groups" subtitle={`${staticGroups.length}`}>
              {staticGroups.map((g) => (
                <GroupRow key={`t-${g.id}`} group={g} />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

function GroupRow({ group }: { group: ComputerGroupSummary }) {
  return (
    <List.Item
      icon={{
        source: group.smart ? Icon.Cog : Icon.TwoPeople,
        tintColor: group.smart ? Color.Blue : Color.SecondaryText,
      }}
      title={group.name}
      accessories={
        typeof group.membershipCount === "number"
          ? [{ icon: Icon.Mobile, text: `${group.membershipCount}`, tooltip: "Member devices" }]
          : []
      }
      actions={
        <ActionPanel>
          <Action.Push title="View Members" icon={Icon.Sidebar} target={<MobileGroupMembersList group={group} />} />
          <Action.OpenInBrowser
            title="Open Group in Jamf Pro"
            url={mobileDeviceGroupConsoleUrl(group.id, group.smart)}
            icon={Icon.Globe}
          />
          <Action.CopyToClipboard title="Copy Group Name" content={group.name} icon={Icon.TwoPeople} />
        </ActionPanel>
      }
    />
  );
}
