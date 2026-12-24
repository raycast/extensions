import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBaseUrl } from "./lib/jamf";
import { getUsers, userConsoleUrl } from "./lib/api";
import { UserDevices } from "./components/user-devices";

export default function SearchUsers() {
  const { data, isLoading, error } = useCachedPromise(
    (_tenant: string) => getUsers(),
    [getBaseUrl()],
  );
  const users = data ?? [];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter users by username…">
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Failed to load users"
          description={error.message}
        />
      ) : !isLoading && users.length === 0 ? (
        <List.EmptyView
          icon={Icon.Person}
          title="No users"
          description="The API Role may be missing Read Users."
        />
      ) : (
        <List.Section title="Users" subtitle={`${users.length}`}>
          {users.map((u) => (
            <List.Item
              key={u.id}
              icon={Icon.Person}
              title={u.name}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="View Devices"
                    icon={Icon.Sidebar}
                    target={<UserDevices username={u.name} />}
                  />
                  <Action.OpenInBrowser
                    title="Open User in Jamf Pro"
                    url={userConsoleUrl(u.id)}
                    icon={Icon.Globe}
                    shortcut={{ modifiers: ["cmd"], key: "return" }}
                  />
                  <Action.CopyToClipboard
                    title="Copy Username"
                    content={u.name}
                    icon={Icon.Person}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
