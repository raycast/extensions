import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBaseUrl } from "./lib/jamf";
import { getPolicies, policyConsoleUrl } from "./lib/api";
import { PolicyDetail } from "./components/policy-detail";

export default function SearchPolicies() {
  const { data, isLoading, error } = useCachedPromise(
    (_tenant: string) => getPolicies(),
    [getBaseUrl()],
  );
  const policies = (data ?? []).filter((p) => p.name);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter policies by name…">
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Failed to load policies"
          description={error.message}
        />
      ) : !isLoading && policies.length === 0 ? (
        <List.EmptyView
          icon={Icon.Cog}
          title="No policies"
          description="The API Role may be missing Read Policies."
        />
      ) : (
        <List.Section title="Policies" subtitle={`${policies.length}`}>
          {policies.map((p) => {
            const id = String(p.id ?? "");
            const name = p.name ?? "Untitled Policy";
            return (
              <List.Item
                key={id}
                icon={Icon.Cog}
                title={name}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="View Details"
                      icon={Icon.Sidebar}
                      target={<PolicyDetail id={id} name={name} />}
                    />
                    <Action.OpenInBrowser
                      title="Open in Jamf Pro"
                      url={policyConsoleUrl(id)}
                      icon={Icon.Globe}
                      shortcut={{ modifiers: ["cmd"], key: "return" }}
                    />
                    <Action.CopyToClipboard
                      title="Copy Policy Name"
                      content={name}
                      icon={Icon.Document}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
