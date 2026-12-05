import { Action, ActionPanel, closeMainWindow, Icon, Keyboard, List, open } from "@raycast/api";
import { getIcon } from "./naver/resultUtils";
import { SearchTypeDict } from "./naver/types";
import { useSearch } from "./naver/useSearch";

export default function Command() {
  const { isLoading, results, history, search, addHistory, deleteAllHistory, deleteHistoryItem } =
    useSearch("SHOPPING");

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={search}
      searchBarPlaceholder={SearchTypeDict.SHOPPING.placeholder}
      throttle={true}
      filtering={false}
    >
      {results.length > 0 && (
        <List.Section title="Results" subtitle={String(results.length)}>
          {results.map((item) => (
            <List.Item
              key={item.id}
              title={item.query}
              subtitle={item.description}
              icon={getIcon(item)}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Result">
                    <Action
                      title="Open in Browser"
                      onAction={async () => {
                        await addHistory(item);
                        await open(item.url);
                        await closeMainWindow();
                      }}
                      icon={Icon.Globe}
                    />

                    <Action.CopyToClipboard
                      title="Copy URL to Clipboard"
                      content={item.url}
                      shortcut={Keyboard.Shortcut.Common.CopyPath}
                    />
                    <Action.CopyToClipboard
                      title="Copy Suggestion to Clipboard"
                      content={item.query}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>

                  {(item.isHistory || history.length > 0) && (
                    <ActionPanel.Section title="History">
                      {item.isHistory && (
                        <Action
                          title="Remove from History"
                          onAction={async () => {
                            await deleteHistoryItem(item);
                          }}
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          shortcut={Keyboard.Shortcut.Common.Remove}
                        />
                      )}

                      {history.length > 0 && (
                        <Action
                          title="Clear All History"
                          onAction={async () => {
                            await deleteAllHistory();
                          }}
                          icon={Icon.ExclamationMark}
                          style={Action.Style.Destructive}
                          shortcut={Keyboard.Shortcut.Common.RemoveAll}
                        />
                      )}
                    </ActionPanel.Section>
                  )}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="Naver Shopping Search"
        description="Type a product name to search Naver Shopping."
      />
    </List>
  );
}
