import { ReactElement } from "react";
import { Color, Icon, List } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import { EdgeActions } from ".";
import { HistoryEntry, Tab, Workspace, WorkspaceColor, workspaceHexMap } from "../types/interfaces";

export class EdgeListItems {
  public static TabList = TabListItem;
  public static TabHistory = HistoryItem;
  public static Workspace = WorkspaceItem;
}

function HistoryItem({
  profile,
  entry: { url, title, id },
  icon,
  accessories,
}: {
  entry: HistoryEntry;
  profile: string;
  icon?: string | Icon;
  accessories?: List.Item.Accessory[];
}): ReactElement {
  return (
    <List.Item
      id={`${profile}-${id}`}
      title={title || url}
      subtitle={url}
      accessories={accessories}
      icon={icon ?? (/^https?:\/\//i.test(url) ? getFavicon(url) : Icon.Globe)}
      actions={<EdgeActions.TabHistory title={title || url} url={url} profile={profile} />}
    />
  );
}

function TabListItem(props: { tab: Tab; allTabs?: Tab[]; onTabClosed?: (tab: Tab) => void; onRefresh?: () => void }) {
  const { tab } = props;
  const accessories: List.Item.Accessory[] = [];

  if (tab.audio === "playing") {
    accessories.push({
      tag: { value: "Playing", color: Color.Green },
      icon: { source: Icon.SpeakerOn, tintColor: Color.Green },
      tooltip: "Playing audio (Ctrl+M to mute)",
    });
  } else if (tab.audio === "muted") {
    accessories.push({
      tag: { value: "Muted", color: Color.Orange },
      icon: { source: Icon.SpeakerOff, tintColor: Color.Orange },
      tooltip: "Audio muted (Ctrl+M to unmute)",
    });
  }

  if (tab.pinned) {
    accessories.push({
      icon: Icon.Pin,
      tooltip: "Pinned tab",
    });
  }

  if (tab.minimized) {
    accessories.push({
      tag: { value: "Minimized", color: Color.SecondaryText },
      icon: Icon.AppWindow,
      tooltip: "Window is minimized — selecting will restore it",
    });
  }

  const keywords: string[] = [];
  if (tab.url) keywords.push(tab.urlWithoutScheme());
  if (tab.audio === "playing") keywords.push("audio", "playing", "sound", "mute");
  if (tab.audio === "muted") keywords.push("muted", "audio", "unmute");
  if (tab.minimized) keywords.push("minimized");
  if (tab.pinned) keywords.push("pinned");

  return (
    <List.Item
      title={tab.title}
      subtitle={tab.urlWithoutScheme()}
      keywords={keywords}
      accessories={accessories}
      actions={
        <EdgeActions.TabList
          tab={tab}
          allTabs={props.allTabs}
          onTabClosed={props.onTabClosed}
          onRefresh={props.onRefresh}
        />
      }
      icon={tab.googleFavicon()}
    />
  );
}

function WorkspaceItem({ workspace, profile }: { workspace: Workspace; profile: string }) {
  const getIconColor = (workspaceColor: WorkspaceColor) => {
    return workspaceHexMap[workspaceColor] || workspaceHexMap[WorkspaceColor.Transparent];
  };

  const getAccessories = () => {
    return [
      ...(workspace.shared
        ? [
            {
              tag: {
                value: "Shared",
                color: Color.Magenta,
              },
              icon: Icon.TwoPeople,
            },
          ]
        : []),
      ...(workspace.accent
        ? [
            {
              tag: {
                value: "Open",
                color: Color.Green,
              },
              icon: Icon.ArrowNe,
            },
          ]
        : []),
    ];
  };

  return (
    <List.Item
      key={`${profile}-${workspace.id}`}
      title={workspace.name}
      subtitle={workspace.menuSubtitle}
      icon={{
        source: Icon.Map,
        tintColor: getIconColor(workspace.color),
      }}
      accessories={getAccessories()}
      actions={<EdgeActions.Workspace workspace={workspace} profile={profile} />}
    />
  );
}
