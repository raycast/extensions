import { Action, ActionPanel, closeMainWindow, Color, Icon, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { browserApp, browserIcon, callApi, listWindows, readState, resolveLink } from "./linkerbell";
import { NotInstalled } from "./NotInstalled";

/** Open browser windows with their profile: bring one to the front, or open the current link in it. */
export default function Command() {
  const [state] = useState(readState);
  // Titles come live from the app; without Automation for LinkerBell the list from state.json (no titles) is shown.
  const { data: live, isLoading } = usePromise(listWindows, [], { onError: () => undefined });
  if (!state) return <NotInstalled />;
  const windows = live ?? state.windows;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search windows by title, profile or browser">
      {!isLoading && windows.length === 0 && (
        <List.EmptyView
          icon={Icon.Window}
          title="No open windows"
          description="Open a browser window and it shows up here."
        />
      )}
      {windows.map((w) => {
        const browser = browserApp(state, w.browser)?.name ?? w.browser;
        return (
          <List.Item
            key={w.key}
            icon={browserIcon(state, w.browser, Icon.Window)}
            title={w.title || w.profileName || browser}
            subtitle={w.profileName}
            keywords={[browser, ...(w.profileName ? w.profileName.split(/\s+/) : [])]}
            accessories={[
              ...(w.incognito ? [{ tag: { value: "Private", color: Color.Purple } }] : []),
              { text: `${w.tabs} ${w.tabs === 1 ? "tab" : "tabs"}` },
              { text: browser },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Bring to Front"
                  icon={Icon.Window}
                  onAction={async () => {
                    await closeMainWindow();
                    await callApi("focus", { window: w.key });
                  }}
                />
                <Action
                  title="Open Current Link Here"
                  icon={Icon.Link}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  onAction={async () => {
                    const url = await resolveLink();
                    if (!url) return showHUD("No link found: select or copy one");
                    await closeMainWindow();
                    await callApi("open", { url, window: w.key });
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
