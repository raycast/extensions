import { useState } from "react";
import { Action, Color, Icon, List, getPreferenceValues } from "@raycast/api";
import { absoluteDataUrl, categoryLabel, type RaycastEntry } from "./feed";
import { type RaycastJob } from "./jobs-feed";

import { previewApps } from "./preview";

export function entrySnippetKeyword(entry: RaycastEntry) {
  return `hc-${entry.slug}`.slice(0, 40);
}

const Meta = List.Item.Detail.Metadata;
export function resourceAccessories(entry: RaycastEntry, favorite: boolean) {
  const values: List.Item.Accessory[] = [];
  if (favorite)
    values.push({
      icon: { source: Icon.Star, tintColor: Color.Yellow },
      tooltip: "Favorite",
    });
  if (
    entry.mcpInstallTargets?.length ||
    (entry.category === "skills" && entry.downloadTrust === "first-party")
  ) {
    values.push({
      icon: { source: Icon.Download, tintColor: Color.Blue },
      tooltip: "Review installation in Raycast",
    });
  }
  return values;
}

export function entryDetailMetadata(
  entry: RaycastEntry,
  favorite = false,
  activity?: string,
) {
  const apps = previewApps(entry);
  const author = entry.author || entry.brandName;
  const review =
    entry.trustSignals?.hasSafetyNotes ||
    entry.trustSignals?.hasPrivacyNotes ||
    entry.safetyNotes?.length ||
    entry.privacyNotes?.length;
  return (
    <Meta>
      <Meta.Label
        title="Type"
        text={categoryLabel(entry.category)}
        icon={categoryIcon(entry.category)}
      />
      {author ? (
        <Meta.Label title="By" text={author} icon={Icon.Person} />
      ) : null}
      {apps.length ? (
        <Meta.TagList
          title={entry.mcpInstallTargets?.length ? "Install in" : "Platforms"}
        >
          {apps.map((app) => (
            <Meta.TagList.Item key={app} text={app} color={Color.Blue} />
          ))}
          {(entry.mcpInstallTargets?.length ?? 0) > apps.length ? (
            <Meta.TagList.Item
              text={"+" + String(entry.mcpInstallTargets!.length - apps.length)}
            />
          ) : null}
        </Meta.TagList>
      ) : null}
      {activity ? (
        <Meta.Label title="Activity" text={activity} icon={Icon.Clock} />
      ) : null}
      {favorite || review || entry.downloadTrust ? (
        <Meta.TagList title="Details">
          {favorite ? (
            <Meta.TagList.Item text="Saved" color={Color.Yellow} />
          ) : null}
          {entry.downloadTrust ? (
            <Meta.TagList.Item
              text={
                entry.downloadTrust === "first-party" ? "Hosted" : "External"
              }
            />
          ) : null}
          {review ? (
            <Meta.TagList.Item text="Review advised" color={Color.Orange} />
          ) : null}
        </Meta.TagList>
      ) : null}
    </Meta>
  );
}

export function jobDetailMetadata(job: RaycastJob, favorite = false) {
  const pay = [job.compensation, job.equity].filter(Boolean).join(" · ");
  return (
    <Meta>
      <Meta.Label title="Location" text={job.location} icon={Icon.Pin} />
      {job.type ? (
        <Meta.Label title="Schedule" text={job.type} icon={Icon.Clock} />
      ) : null}
      {pay ? <Meta.Label title="Pay" text={pay} icon={Icon.Coins} /> : null}
      {favorite || job.sponsored || job.featured || job.isRemote ? (
        <Meta.TagList title="Details">
          {job.sponsored || job.featured ? (
            <Meta.TagList.Item
              text={job.sponsored ? "Sponsored" : "Featured"}
              color={Color.Blue}
            />
          ) : null}
          {job.isRemote ? (
            <Meta.TagList.Item text="Remote" color={Color.Green} />
          ) : null}
          {favorite ? (
            <Meta.TagList.Item text="Saved" color={Color.Yellow} />
          ) : null}
        </Meta.TagList>
      ) : null}
      <Meta.Link
        title="Apply"
        target={job.applyUrl}
        text={job.applySourceLabel || "Employer site"}
      />
    </Meta>
  );
}

const categoryIcons: Record<string, [Icon, Color]> = {
  agents: [Icon.Person, Color.Purple],
  mcp: [Icon.Network, Color.Blue],
  tools: [Icon.AppWindow, Color.Magenta],
  skills: [Icon.Hammer, Color.Green],
  rules: [Icon.TextDocument, Color.Yellow],
  commands: [Icon.Terminal, Color.Orange],
  hooks: [Icon.Bolt, Color.Orange],
  guides: [Icon.Book, Color.Blue],
  collections: [Icon.Folder, Color.Purple],
  statuslines: [Icon.BarChart, Color.Green],
};
export function categoryIcon(category: string) {
  const [source, tintColor] = categoryIcons[category] ?? [
    Icon.Document,
    Color.SecondaryText,
  ];
  return { source, tintColor };
}
export function raycastEntryIcon(entry: RaycastEntry, feedUrl: string) {
  const fallback = categoryIcon(entry.category);
  return entry.brandIconUrl
    ? {
        source: absoluteDataUrl(entry.brandIconUrl, feedUrl),
        fallback: fallback.source,
      }
    : fallback;
}
export function useListLayout() {
  const [details, setDetails] = useState(
    () => getPreferenceValues<Preferences>().showDetails ?? true,
  );
  const toggle = (
    <Action
      title={details ? "Hide Details" : "Show Details"}
      icon={Icon.Sidebar}
      shortcut={{ modifiers: ["cmd"], key: "d" }}
      onAction={() => setDetails((value) => !value)}
    />
  );
  return { details, toggle };
}
