import { Action, ActionPanel, closeMainWindow, Icon, Keyboard, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { browserApp, browserIcon, focusTab, isInstalled, listTabs, readState } from "./linkerbell";
import { ApiError, NotInstalled } from "./NotInstalled";
import { ProfilePicker } from "./targets";

/** Search the open tabs of Chrome, Safari and other Chromium browsers and jump to one. */
export default function Command() {
  const [state] = useState(readState);
  const { data, isLoading, error, revalidate } = usePromise(listTabs, [], { onError: () => undefined }); // ApiError shows it, no toast
  if (!isInstalled()) return <NotInstalled />;
  if (error && !isLoading) return <ApiError error={error} onRetry={revalidate} />;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search tabs by title, address or profile">
      {(data ?? []).map((tab) => (
        <List.Item
          key={tab.id}
          icon={browserIcon(state, tab.browser)}
          title={tab.title || tab.host}
          subtitle={tab.host}
          keywords={[
            tab.host,
            tab.host.replace(/^www\./, ""),
            tab.url,
            tab.profile ?? "",
            browserApp(state, tab.browser)?.name ?? "",
          ]}
          accessories={tab.profile ? [{ tag: tab.profile }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Go to Tab"
                icon={Icon.ArrowRight}
                onAction={async () => {
                  await closeMainWindow();
                  if (!(await focusTab(tab.id))) await showHUD("Tab not found anymore, search again");
                }}
              />
              <Action.CopyToClipboard title="Copy URL" content={tab.url} />
              {state && (
                <Action.Push
                  title="Open in Another Profile"
                  icon={Icon.Person}
                  shortcut={Keyboard.Shortcut.Common.Open}
                  target={<ProfilePicker state={state} link={Promise.resolve(tab.url)} pushed />}
                />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
