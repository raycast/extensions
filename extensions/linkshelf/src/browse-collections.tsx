import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useAccessDenied, accountKey } from "./services/api";
import { BookmarkList } from "./search-bookmarks";
import { failureTitle, PreferencesList, RefreshAction, useCollections, WebAction } from "./components/library";
function Collections({ account }: { account: string }) {
  const { data, error, isLoading, revalidate } = useCollections(account);
  if (useAccessDenied(account)) return <PreferencesList />;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find a collection">
      {data && (
        <List.Section title={error ? "Cached collections" : undefined}>
          {data.collections.map((group) => (
            <List.Item
              key={group.id}
              title={group.name}
              icon={Icon.Folder}
              accessories={[
                { text: String(group.count), tooltip: group.count === 1 ? "1 bookmark" : group.count + " bookmarks" },
              ]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Browse Bookmarks"
                    icon={Icon.Bookmark}
                    target={<BookmarkList account={account} group={group.id} name={group.name} />}
                  />
                  <Action.CopyToClipboard title="Copy Collection Name" content={group.name} />
                  <RefreshAction refresh={revalidate} />
                  <WebAction />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.EmptyView
        title={
          error && !data
            ? failureTitle(error)
            : data?.collections.length === 0
              ? "No Collections Yet"
              : "No Matching Collections"
        }
        icon={Icon.Folder}
        actions={
          <ActionPanel>
            <RefreshAction refresh={revalidate} />
            <WebAction />
          </ActionPanel>
        }
      />
    </List>
  );
}
export default function BrowseCollections() {
  const account = accountKey();
  return account ? <Collections key={account} account={account} /> : <PreferencesList />;
}
