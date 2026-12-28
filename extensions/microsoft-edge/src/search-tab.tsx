import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { Tab } from "./types/interfaces";
import { getOpenTabs } from "./actions";
import { EdgeListItems, NotInstalledError, UnknownError } from "./components";
import { isWindows } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default function Command() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorView, setErrorView] = useState<React.ReactNode | undefined>();

  useEffect(() => {
    async function getTabs() {
      try {
        setTabs(await getOpenTabs());
      } catch (error: unknown) {
        if (error instanceof Error && error.message === geNotInstalledMessage()) {
          setErrorView(<NotInstalledError />);
        } else {
          console.error(error);
          setErrorView(<UnknownError />);
        }
      } finally {
        setIsLoading(false);
      }
    }
    getTabs();
  }, []);

  if (errorView) {
    return errorView as React.ReactElement;
  }

  return (
    <List isLoading={isLoading}>
      {isWindows && !isLoading && tabs.length === 0 && (
        <List.EmptyView
          icon={Icon.Window}
          title="No Tabs Found"
          description="Make sure Microsoft Edge has open tabs and the Raycast browser extension is installed and connected."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Get Raycast Browser Extension"
                url="https://www.raycast.com/browser-extension"
              />
            </ActionPanel>
          }
        />
      )}
      {tabs.map((tab) => (
        <EdgeListItems.TabList key={tab.key()} tab={tab} />
      ))}
    </List>
  );
}
