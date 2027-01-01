import { Action, ActionPanel, Color, getPreferenceValues, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useMemo, useState } from "react";

import { MetrixEmptyView, SettingsActions, showMetrixErrorToast } from "./components/settings-actions";
import { dashboardListIcon, useInlineIcons } from "./hooks/use-inline-icons";
import { useMetrixQuery } from "./hooks/use-metrix-query";
import {
  dashboardPanelURL,
  dashboardSettingsURL,
  isSafeExternalURL,
  REGISTRIES_SETTINGS_URL,
  registryInstallURL,
} from "./lib/deeplinks";
import {
  type ConnectionPreferences,
  fetchRegistries,
  refreshRegistry,
  type RegistryEntry,
  type RegistrySummary,
} from "./lib/metrix";
import { uniqueKeywords } from "./lib/presenters";
import { resolveListStatus } from "./lib/view-state";

const REGISTRY_EMPTY_COPY = {
  loadingTitle: "Loading Registries…",
  emptyTitle: "No Registry Dashboards Available",
  emptyDescription: "Open Metrix.Bar Registries settings or refresh a registry to fetch catalog entries.",
  noMatchTitle: "No Matching Catalog Dashboards",
  noMatchDescription: "Try another name, category, or registry filter.",
  fallbackErrorTitle: "Could Not Load Registries",
  fallbackErrorDescription: "Refresh registries and try again.",
};

function entryAccessories(entry: RegistryEntry): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (entry.incompatible) {
    accessories.push({
      tag: { value: entry.min_app_version ? `App ≥ ${entry.min_app_version}` : "Incompatible", color: Color.Orange },
      tooltip: entry.min_app_version
        ? `Requires Metrix.Bar ${entry.min_app_version} or newer`
        : "Requires a newer version of Metrix.Bar",
    });
  } else if (entry.installed.some((item) => item.update_available)) {
    accessories.push({ tag: { value: "Update", color: Color.Blue }, tooltip: "Update available in Metrix.Bar" });
  } else if (entry.installed.length > 0) {
    accessories.push({
      tag: {
        value: entry.installed.length > 1 ? `Installed (${entry.installed.length})` : "Installed",
        color: Color.Green,
      },
    });
  }
  if (entry.version) {
    accessories.push({ text: `v${entry.version}` });
  }
  return accessories;
}

function RegistryEntryActions({
  registry,
  entry,
  preferences,
  refresh,
}: {
  registry: RegistrySummary;
  entry: RegistryEntry;
  preferences: ConnectionPreferences;
  refresh: () => void;
}) {
  const primaryInstalled = entry.installed[0];
  const installURL = registryInstallURL(entry.id, registry.id);
  const canInstall = !entry.incompatible && Boolean(installURL);

  async function handleRefreshRegistry() {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Refreshing ${registry.name}…` });
    try {
      await refreshRegistry(preferences, registry.id);
      toast.style = Toast.Style.Success;
      toast.title = `Refreshed ${registry.name}`;
      refresh();
    } catch (error) {
      await showMetrixErrorToast("Could Not Refresh Registry", error);
    }
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {canInstall && installURL ? (
          <Action.Open
            title={entry.installed.length > 0 ? "Install Another Instance" : "Install Dashboard"}
            icon={Icon.Download}
            target={installURL}
          />
        ) : (
          <Action.Open title="Open Registries Settings" icon={Icon.Gear} target={REGISTRIES_SETTINGS_URL} />
        )}
        {primaryInstalled && (
          <Action.Open
            title="Open Installed Panel"
            icon={Icon.AppWindow}
            target={dashboardPanelURL(primaryInstalled.id)}
          />
        )}
        {primaryInstalled && (
          <Action.Open
            title="Open Installed Settings"
            icon={Icon.Gear}
            target={dashboardSettingsURL(primaryInstalled.id)}
          />
        )}
        {isSafeExternalURL(entry.homepage) && (
          <Action.OpenInBrowser title="Open Homepage" icon={Icon.Globe} url={entry.homepage} />
        )}
        {installURL && (
          <Action.CopyToClipboard
            title="Copy Install Link"
            icon={Icon.CopyClipboard}
            shortcut={Keyboard.Shortcut.Common.Copy}
            content={installURL}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={`Refresh ${registry.name}`}
          icon={Icon.ArrowClockwise}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={handleRefreshRegistry}
        />
        <Action
          title="Reload Catalog"
          icon={Icon.RotateClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={refresh}
        />
        {canInstall && (
          <Action.Open title="Open Registries Settings" icon={Icon.AppWindowGrid3x3} target={REGISTRIES_SETTINGS_URL} />
        )}
        <SettingsActions />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export default function BrowseRegistries() {
  const preferences = getPreferenceValues<Preferences>();
  const [selectedRegistry, setSelectedRegistry] = useState("all");

  const state = useMetrixQuery(fetchRegistries, preferences, [true]);
  const { data: registries = [], isLoading, revalidate } = state;

  const enabledRegistries = useMemo(() => registries.filter((registry) => registry.enabled), [registries]);
  const visibleRegistries = useMemo(
    () =>
      selectedRegistry === "all"
        ? enabledRegistries
        : enabledRegistries.filter((registry) => registry.id === selectedRegistry),
    [enabledRegistries, selectedRegistry],
  );

  const allEntries = useMemo(
    () => visibleRegistries.flatMap((registry) => registry.entries ?? []),
    [visibleRegistries],
  );
  const rawIcons = useMemo(() => allEntries.map((entry) => entry.icon), [allEntries]);
  const inlineIcons = useInlineIcons(rawIcons);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search registry dashboards by name, category, or ID…"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Registry" value={selectedRegistry} onChange={setSelectedRegistry}>
          <List.Dropdown.Item title="All Enabled Registries" value="all" />
          {enabledRegistries.map((registry) => (
            <List.Dropdown.Item key={registry.id} title={registry.name} value={registry.id} />
          ))}
        </List.Dropdown>
      }
    >
      <MetrixEmptyView
        status={resolveListStatus(state, allEntries.length)}
        copy={REGISTRY_EMPTY_COPY}
        icon={Icon.AppWindowGrid3x3}
        actions={
          <ActionPanel>
            <Action
              title="Reload Catalog"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            <Action.Open title="Open Registries Settings" icon={Icon.Gear} target={REGISTRIES_SETTINGS_URL} />
            <SettingsActions />
          </ActionPanel>
        }
      />
      {visibleRegistries.map((registry) => {
        const entries = registry.entries ?? [];
        if (entries.length === 0) return null;
        return (
          <List.Section
            key={registry.id}
            title={registry.name}
            subtitle={registry.error ? `Refresh failed (${entries.length} cached)` : `${entries.length}`}
          >
            {entries.map((entry) => (
              <List.Item
                key={`${registry.id}/${entry.id}`}
                id={`${registry.id}/${entry.id}`}
                title={entry.name}
                subtitle={entry.description}
                icon={dashboardListIcon(entry.icon, inlineIcons)}
                keywords={uniqueKeywords([entry.id, registry.id, registry.name, entry.category, entry.description])}
                accessories={entryAccessories(entry)}
                actions={
                  <RegistryEntryActions
                    registry={registry}
                    entry={entry}
                    preferences={preferences}
                    refresh={revalidate}
                  />
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
