import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { Failed } from "./failed";
import { closeTab, markdownLink, selectTab } from "./orb";
import { act, problem, run, spaces } from "./run";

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
                  <Action
                    title="Close Tab"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={async () => {
                      try {
                        const title = problem(await run(closeTab, space.id, tab.id), "That tab is no longer there");
                        if (title) await showToast({ style: Toast.Style.Failure, title });
                      } catch (error) {
                        await showFailureToast(error, { title: "Orb could not close the tab" });
                      }
                      revalidate();
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
