import { Action, ActionPanel, Color, Icon, Image, List, Keyboard } from "@raycast/api";
import { describeErrors, Sofa } from "../hooks";
import { SOFA_WEBSITE } from "../sofa/feeds";
import { PLATFORMS } from "../sofa/platforms";
import { PlatformId } from "../sofa/types";

const PLATFORM_ICONS: Record<PlatformId, Icon> = {
  macos: Icon.Desktop,
  ios: Icon.Mobile,
  safari: Icon.Compass,
  tvos: Icon.Monitor,
  watchos: Icon.WristWatch,
  visionos: Icon.Glasses,
};

export function platformIcon(platform: PlatformId): Icon {
  return PLATFORM_ICONS[platform];
}

/** SOFA rates an update as critical, high, medium or low. */
export function priorityColor(priority: string | undefined): Color {
  switch (priority?.toLowerCase()) {
    case "critical":
      return Color.Red;
    case "high":
      return Color.Orange;
    case "medium":
      return Color.Yellow;
    case "low":
      return Color.Green;
    default:
      return Color.SecondaryText;
  }
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const EXPLOITED_ICON: Image.ImageLike = { source: Icon.Bug, tintColor: Color.Red };

export type PlatformFilter = PlatformId | "all";

/** Search bar dropdown that limits a list to one platform; the choice is remembered per command. */
export function PlatformDropdown(props: { onChange: (platform: PlatformFilter) => void }) {
  return (
    <List.Dropdown tooltip="Platform" storeValue onChange={(value) => props.onChange(value as PlatformFilter)}>
      <List.Dropdown.Item title="All Platforms" value="all" icon={Icon.Devices} />
      <List.Dropdown.Section>
        {PLATFORMS.map((platform) => (
          <List.Dropdown.Item
            key={platform.id}
            title={platform.name}
            value={platform.id}
            icon={platformIcon(platform.id)}
          />
        ))}
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}

/** Actions every list offers at the end of its panel. */
export function FeedActions(props: { onReload: () => void }) {
  return (
    <ActionPanel.Section>
      <Action
        title="Reload Feeds"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={props.onReload}
      />
      <Action.OpenInBrowser
        title="Open SOFA Website"
        url={SOFA_WEBSITE}
        shortcut={{ modifiers: ["cmd", "opt"], key: "o" }}
      />
    </ActionPanel.Section>
  );
}

/** Empty view for a list without data: still loading, failed to load, or nothing matches. */
export function SofaEmptyView(props: { sofa: Sofa; noMatchTitle: string }) {
  const { sofa } = props;
  const actions = (
    <ActionPanel>
      <FeedActions onReload={sofa.reload} />
    </ActionPanel>
  );
  if (!sofa.dataset && sofa.isLoading) {
    return <List.EmptyView icon={Icon.Download} title="Loading SOFA feeds…" />;
  }
  if (!sofa.dataset) {
    return (
      <List.EmptyView
        icon={{ source: Icon.Warning, tintColor: Color.Red }}
        title="Could not load the SOFA feeds"
        description={`${describeErrors(sofa.errors) || "No data"}\nPress ⌘R to try again.`}
        actions={actions}
      />
    );
  }
  return <List.EmptyView icon={Icon.MagnifyingGlass} title={props.noMatchTitle} actions={actions} />;
}
