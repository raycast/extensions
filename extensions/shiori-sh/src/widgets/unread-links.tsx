import { Action, ActionPanel, Icon, launchCommand, LaunchType, openExtensionPreferences, Widget } from "@raycast/api";
import { getFavicon, useCachedPromise } from "@raycast/utils";
import { fetchLinks } from "../api";

export default function UnreadLinks() {
  const { data, isLoading, error, revalidate } = useCachedPromise(() =>
    fetchLinks({ limit: 12, read: "unread", sort: "newest" }),
  );

  const failed = Boolean(error) && !data;

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Search Links"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "search-links", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {data?.links.slice(0, 12).map((link) => (
        <Widget.List.Item
          key={link.id}
          id={link.id}
          icon={getFavicon(link.url, { fallback: Icon.Link })}
          title={link.title || link.url}
          accessories={link.domain ? [{ text: link.domain }] : undefined}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={link.url} />
              <Action.CopyToClipboard title="Copy URL" content={link.url} />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={failed ? "Could not load unread links" : "No unread links"}
        subtitle={failed ? error?.message : undefined}
      />
    </Widget.List>
  );
}
