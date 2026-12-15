import { Action, ActionPanel, BrowserExtension, Color, environment, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import AddMonitorCommand from "./add-monitor";
import { isHttpUrl, normalizeUrl } from "./format";
import { useMonitors } from "./hooks";
import { getErrorMessage } from "./utils";

export default function MonitorCurrentTabCommand() {
  if (!environment.canAccess(BrowserExtension)) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Globe}
          title="Raycast Browser Extension Needed"
          description="Install it to add a monitor for the page open in your browser."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Install Browser Extension" url="https://www.raycast.com/browser-extension" />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return <CurrentTab />;
}

function CurrentTab() {
  const {
    data: tabs = [],
    isLoading: isLoadingTabs,
    error,
    revalidate,
  } = usePromise(
    async () => {
      const allTabs = await BrowserExtension.getTabs();
      return allTabs.filter((tab) => isHttpUrl(tab.url));
    },
    [],
    // The error is shown in the view instead of a toast
    { onError: () => {} },
  );
  // Monitors only mark tabs that are already monitored, so the command still works when they can't be loaded
  const { data: monitors = [], isLoading: isLoadingMonitors } = useMonitors();

  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Couldn't Read Your Browser Tabs"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const monitoredUrls = new Set(monitors.map((monitor) => normalizeUrl(monitor.attributes.url ?? "")));
  const isMonitored = (url: string) => monitoredUrls.has(normalizeUrl(url));
  const activeTabs = tabs.filter((tab) => tab.active);

  // With a single browser window there's one active tab, so there's nothing to pick
  if (!isLoadingTabs && !isLoadingMonitors && activeTabs.length === 1) {
    return <TabMonitorForm tab={activeTabs[0]} isMonitored={isMonitored(activeTabs[0].url)} />;
  }

  const renderTab = (tab: BrowserExtension.Tab) => (
    <List.Item
      key={tab.id}
      icon={tab.favicon || Icon.Globe}
      title={tab.title || tab.url}
      subtitle={new URL(tab.url).hostname}
      keywords={[tab.url]}
      accessories={isMonitored(tab.url) ? [{ tag: { value: "Monitored", color: Color.Green } }] : []}
      actions={
        <ActionPanel>
          <Action.Push
            title="Monitor Tab"
            icon={Icon.Plus}
            target={<TabMonitorForm tab={tab} isMonitored={isMonitored(tab.url)} />}
          />
          <Action.CopyToClipboard title="Copy URL" content={tab.url} />
        </ActionPanel>
      }
    />
  );

  return (
    <List isLoading={isLoadingTabs || isLoadingMonitors} searchBarPlaceholder="Search tabs">
      <List.EmptyView
        icon={Icon.Globe}
        title="No Tabs to Monitor"
        description="Open a website in your browser and try again."
      />
      <List.Section title="Active Tabs">{activeTabs.map(renderTab)}</List.Section>
      <List.Section title="Other Tabs">{tabs.filter((tab) => !tab.active).map(renderTab)}</List.Section>
    </List>
  );
}

function TabMonitorForm({ tab, isMonitored }: { tab: BrowserExtension.Tab; isMonitored: boolean }) {
  const url = new URL(tab.url);
  // Fragments never reach the server, so they'd only make the monitor's URL longer
  url.hash = "";

  return (
    <AddMonitorCommand
      initialValues={{ url: url.toString(), pronounceable_name: url.hostname.replace(/^www\./, "") }}
      description={isMonitored ? "You already have a monitor for this URL." : undefined}
    />
  );
}
