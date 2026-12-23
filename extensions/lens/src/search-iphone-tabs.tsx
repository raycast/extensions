import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getFavicon, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { CopyMarkdownLinkAction, ListErrorView, RefreshAction, SendToLensAction } from "./components/list";
import { loadLensCache } from "./lib/cache";

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(loadLensCache);
  const tabs = useMemo(() => data?.tabs ?? [], [data]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("all");

  const devices = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; count: number }>();
    for (const tab of tabs) {
      const existing = counts.get(tab.deviceId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(tab.deviceId, { id: tab.deviceId, name: tab.deviceName, count: 1 });
      }
    }
    return Array.from(counts.values());
  }, [tabs]);

  useEffect(() => {
    if (selectedDeviceId !== "all" && !devices.some((device) => device.id === selectedDeviceId)) {
      setSelectedDeviceId("all");
    }
  }, [devices, selectedDeviceId]);

  const filteredTabs = useMemo(
    () => (selectedDeviceId === "all" ? tabs : tabs.filter((tab) => tab.deviceId === selectedDeviceId)),
    [selectedDeviceId, tabs],
  );
  const showDeviceAccessory = devices.length > 1;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search open Lens tabs on iPhone/iPad..."
      searchBarAccessory={
        devices.length > 1 ? (
          <List.Dropdown tooltip="Filter by Device" value={selectedDeviceId} onChange={setSelectedDeviceId}>
            <List.Dropdown.Item title={`All Devices (${tabs.length})`} value="all" />
            {devices.map((device) => (
              <List.Dropdown.Item key={device.id} title={`${device.name} (${device.count})`} value={device.id} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {error ? (
        <ListErrorView
          title="Could not read Lens tabs"
          description="Make sure Lens for Mac is installed with iCloud sync enabled and cache.json is readable."
          onRetry={revalidate}
        />
      ) : filteredTabs.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Globe}
          title={tabs.length > 0 ? "No tabs on this device" : "No open tabs"}
          description={
            tabs.length > 0
              ? "No open tabs are synced from this device."
              : "No tabs are currently synced from your iPhone or iPad."
          }
        />
      ) : (
        filteredTabs.map((tab) => (
          <List.Item
            key={tab.id}
            icon={getFavicon(tab.url, { fallback: Icon.Globe })}
            title={tab.title}
            subtitle={tab.host || tab.url}
            accessories={[
              ...(showDeviceAccessory ? [{ text: tab.deviceName }] : []),
              ...(tab.lastActive ? [{ date: tab.lastActive, tooltip: "Last active" }] : []),
            ]}
            keywords={[tab.host, tab.url, tab.deviceName]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={tab.url} />
                <Action.CopyToClipboard
                  title="Copy URL"
                  content={tab.url}
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                />
                <CopyMarkdownLinkAction title={tab.title} url={tab.url} />
                <SendToLensAction url={tab.url} title={tab.title} />
                <RefreshAction onRefresh={revalidate} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
