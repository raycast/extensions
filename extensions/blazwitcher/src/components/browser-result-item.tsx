import { Color, Icon, List } from "@raycast/api";
import {
  sourceNames,
  type BrowserEntry,
  type ChromeTabGroupColor,
  type Source,
} from "../types";
import { displayTitle } from "./preview-markdown";

const icons: Record<Source, Icon> = {
  tab: Icon.AppWindow,
  bookmark: Icon.Bookmark,
  history: Icon.Clock,
};
export function compactLabel(text: string) {
  const characters = Array.from(text);
  return characters.length <= 12
    ? text
    : `${characters.slice(0, 8).join("")}…${characters.slice(-3).join("")}`;
}

export function spaceDisplayTitle(entry: BrowserEntry) {
  if (entry.spaceId === undefined || entry.tabId)
    return displayTitle(entry.title);
  const name = entry.spaceName?.trim();
  return name
    ? `Space #${entry.spaceId} · ${displayTitle(name)}`
    : `Space #${entry.spaceId}`;
}

export function tabCountLabel(count: number) {
  return count === 1 ? "1 tab" : `${count} tabs`;
}

export function spaceSubtitle(entry: BrowserEntry) {
  const recent = entry.spaceRecentTitles?.map(displayTitle).join(" · ");
  if (entry.spaceTabCount !== undefined)
    return [tabCountLabel(entry.spaceTabCount), recent]
      .filter(Boolean)
      .join(" · ");
  if (recent) return `Recent titles · ${recent}`;
  return "No recent titles · Open ego lite and press ⌥S to choose this Space";
}
const tabGroupColors: Record<ChromeTabGroupColor, string> = {
  grey: "#9AA0A6",
  blue: "#1A73E8",
  red: "#D93025",
  yellow: "#F9AB00",
  green: "#188038",
  pink: "#E52592",
  purple: "#A142F4",
  cyan: "#01A9B4",
  orange: "#FA903E",
};

export function BrowserResultItem({
  entry,
  compactSource,
  disambiguateProfile,
  favicon,
  showDetail,
  detail,
  actions,
}: {
  entry: BrowserEntry;
  compactSource?: boolean;
  disambiguateProfile?: boolean;
  favicon?: string;
  showDetail: boolean;
  detail?: List.Item.Props["detail"];
  actions: List.Item.Props["actions"];
}) {
  const space = entry.spaceId !== undefined && !entry.tabId;
  const subtitle = space ? spaceSubtitle(entry) : entry.url;
  return (
    <List.Item
      id={entry.id}
      icon={
        space
          ? Icon.Layers
          : favicon
            ? { source: favicon, fallback: icons[entry.source] }
            : icons[entry.source]
      }
      title={{
        value: space ? spaceDisplayTitle(entry) : displayTitle(entry.title),
        tooltip: space ? spaceDisplayTitle(entry) : entry.title,
      }}
      subtitle={showDetail ? undefined : { value: subtitle, tooltip: subtitle }}
      accessories={
        showDetail
          ? undefined
          : resultAccessories(entry, compactSource, disambiguateProfile)
      }
      detail={detail}
      actions={actions}
    />
  );
}

function resultAccessories(
  entry: BrowserEntry,
  compactSource?: boolean,
  disambiguateProfile?: boolean,
) {
  const accessories: List.Item.Accessory[] = [];
  if (entry.source === "tab" && entry.tabGroup)
    accessories.push({
      tag: {
        value: compactLabel(entry.tabGroup.title || "Tab Group"),
        color: tabGroupColors[entry.tabGroup.color],
      },
      tooltip: entry.tabGroup.title || "Tab group",
    });
  if (entry.source === "tab" && entry.active)
    accessories.push({
      icon: { source: Icon.CircleFilled, tintColor: Color.Green },
      tooltip: "Active tab in its window",
    });
  if (entry.incognito)
    accessories.push({ icon: Icon.EyeDisabled, tooltip: "Incognito tab" });
  if (entry.source === "history" && entry.visitedAt !== undefined) {
    const visited = new Date(entry.visitedAt);
    if (!Number.isNaN(visited.getTime()))
      accessories.push({
        date: visited,
        tooltip: `Last visited: ${visited.toLocaleString("en-US", { hour12: false })}`,
      });
  }
  const browser = entry.browserId === "egolite" ? "ego lite" : "Chrome";
  const profile = entry.profile;
  const profileLabel =
    profile && disambiguateProfile
      ? `${compactLabel(profile.name)} (${profile.id})`
      : profile && compactLabel(profile.name);
  const space = entry.spaceId !== undefined && !entry.tabId;
  if (entry.tabId && entry.spaceId !== undefined) {
    const label = [
      `Space #${entry.spaceId}`,
      entry.spaceName && compactLabel(entry.spaceName),
    ]
      .filter(Boolean)
      .join(" · ");
    accessories.push({
      text: `ego lite · ${label} · ${entry.background ? "Background" : "Tab"}`,
      tooltip: [
        browser,
        profile?.name,
        `Space #${entry.spaceId}`,
        entry.spaceName,
        entry.background && "Press Return to switch to this Space and tab",
      ]
        .filter(Boolean)
        .join(" · "),
    });
    return accessories;
  }
  if (space && entry.spacePinned)
    accessories.push({ icon: Icon.Pin, tooltip: "Pinned Space" });
  accessories.push({
    text: space
      ? `ego lite · Space #${entry.spaceId}`
      : compactSource
        ? sourceNames[entry.source]
        : [
            browser,
            profileLabel,
            entry.background ? "Background" : sourceNames[entry.source],
          ]
            .filter(Boolean)
            .join(" · "),
    tooltip: space
      ? entry.spaceTabCount
        ? "Press Return to browse the tabs in this Space."
        : "Recent titles only. Use ⌥S in ego lite to open this Space."
      : profile
        ? `${browser} · ${profile.name} (${profile.id})`
        : `${browser} · Profile unknown`,
  });
  return accessories;
}
