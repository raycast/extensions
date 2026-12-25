import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { loadEnvironment } from "./lib/environment";
import { ErrorView } from "./lib/error-view";
import { showFailure } from "./lib/feedback";
import { Feature, FEATURE_GROUPS, listFeatures } from "./lib/features";
import { openVorssaint } from "./lib/setup";

type Filter = "all" | "installed" | "not-installed";

function matches(feature: Feature, filter: Filter): boolean {
  if (filter === "installed") return feature.available;
  if (filter === "not-installed") return !feature.available;
  return true;
}

async function openApp() {
  try {
    await openVorssaint();
  } catch (error) {
    await showFailure("Could Not Open Vorssaint", error);
  }
}

export default function ShowFeatures() {
  const { data, error, isLoading, revalidate } = usePromise(loadEnvironment);
  const [filter, setFilter] = useState<Filter>("all");

  const features = data ? listFeatures(data.defaults) : [];
  const noSettings = !isLoading && !error && features.length === 0;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search Vorssaint features"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Features"
          onChange={(value) => setFilter(value as Filter)}
        >
          <List.Dropdown.Item title="All Features" value="all" />
          <List.Dropdown.Item title="Installed" value="installed" />
          <List.Dropdown.Item title="Not Installed" value="not-installed" />
        </List.Dropdown>
      }
    >
      {error ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : noSettings ? (
        <List.EmptyView
          icon={Icon.Gear}
          title="No Vorssaint Settings Yet"
          description="Open Vorssaint once so it saves its features, then press Return to look again."
          actions={
            <ActionPanel>
              <Action
                title="Reload Features"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Vorssaint"
                icon={Icon.AppWindow}
                onAction={openApp}
              />
            </ActionPanel>
          }
        />
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="No Matching Features"
            description="Try a different search or filter."
          />
        )
      )}
      {FEATURE_GROUPS.map((group) => {
        const inGroup = features.filter(
          (feature) => feature.group === group.id,
        );
        const shown = inGroup.filter((feature) => matches(feature, filter));
        if (shown.length === 0) return null;
        const installed = inGroup.filter((feature) => feature.available).length;
        return (
          <List.Section
            key={group.id}
            title={group.title}
            subtitle={`${installed} of ${inGroup.length} installed`}
          >
            {shown.map((feature) => (
              <List.Item
                key={feature.id}
                title={feature.title}
                keywords={[feature.id]}
                icon={
                  feature.available
                    ? { source: Icon.CheckCircle, tintColor: Color.Green }
                    : { source: Icon.Circle, tintColor: Color.SecondaryText }
                }
                accessories={[
                  { text: feature.available ? "Installed" : "Not Installed" },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open Vorssaint"
                      icon={Icon.AppWindow}
                      onAction={openApp}
                    />
                    <Action.CopyToClipboard
                      title="Copy Feature ID"
                      icon={Icon.Clipboard}
                      content={feature.id}
                    />
                    <Action
                      title="Reload Features"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
