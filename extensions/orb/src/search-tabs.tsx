import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Failed } from "./failed";
import { markdownLink, selectTab } from "./orb";
import { act, spaces } from "./run";

export default function Command() {
  const { data, error, isLoading, revalidate } = usePromise(spaces);
  const listed = typeof data === "string" ? [] : (data ?? []);
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search tabs in every Space by title or URL">
      {error ? <Failed title="Could not reach Orb" description={error.message} retry={revalidate} /> : null}
      {typeof data === "string" ? <Failed title={data} retry={revalidate} /> : null}
      {[...listed.filter((s) => s.current), ...listed.filter((s) => !s.current)].map((space) => (
        <List.Section key={space.id} title={space.name} subtitle={space.current ? "Current Space" : undefined}>
          {space.tabs.map((tab) => (
            <List.Item
              key={tab.id}
              title={tab.title}
              subtitle={tab.url}
              keywords={[tab.url, space.name]}
              actions={
                <ActionPanel>
                  <Action
                    title="Switch to Tab"
                    icon={Icon.Switch}
                    onAction={() => act(selectTab, "That tab is no longer there", space.id, tab.id)}
                  />
                  <Action.CopyToClipboard title="Copy URL" content={tab.url} />
                  <Action.CopyToClipboard title="Copy as Markdown" content={markdownLink(tab)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
