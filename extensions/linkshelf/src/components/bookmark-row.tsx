import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import { Bookmark } from "../types";
import { deleteBookmark, reportError } from "../services/api";
import { detailText, markdownLink, webUrl } from "../services/validation";
import { RefreshAction, shortcut, WebAction } from "./library";
import { QuickSaveAction } from "../save-bookmark";

const palette = [Color.Blue, Color.Purple, Color.Green, Color.Orange, Color.Magenta];
function tagColor(tag: string) {
  return palette[Array.from(tag).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % palette.length];
}
export function BookmarkRow({
  bookmark,
  account,
  detail,
  toggle,
  refresh,
}: {
  bookmark: Bookmark;
  account: string;
  detail: boolean;
  toggle: () => void;
  refresh: () => void;
}) {
  const url = webUrl(bookmark.url);
  if (!url) return null;
  const { title, tags, createdAt, description, collection } = bookmark;
  const parsed = new URL(url);
  async function remove() {
    try {
      if (
        !(await confirmAlert({
          title: "Delete Bookmark?",
          message: title,
          primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
        }))
      )
        return;
      await deleteBookmark(account, bookmark.id);
      refresh();
      await showToast({ style: Toast.Style.Success, title: "Bookmark Deleted" });
    } catch (error) {
      await reportError(error);
      refresh();
    }
  }
  return (
    <List.Item
      id={bookmark.id}
      title={title}
      subtitle={detail ? undefined : parsed.hostname}
      icon={getFavicon(parsed.origin, { fallback: Icon.Link })}
      accessories={detail ? undefined : tags.slice(0, 2).map((tag) => ({ tag: { value: tag, color: tagColor(tag) } }))}
      detail={
        detail ? (
          <List.Item.Detail
            markdown={["## " + detailText(title), detailText(description), detailText(url)]
              .filter(Boolean)
              .join("\n\n")}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="Collection" text={collection?.name ?? "No Collection"} />
                <List.Item.Detail.Metadata.TagList title="Tags">
                  {tags.map((tag) => (
                    <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} color={tagColor(tag)} />
                  ))}
                </List.Item.Detail.Metadata.TagList>
                <List.Item.Detail.Metadata.Label title="Saved" text={new Date(createdAt).toLocaleString()} />
              </List.Item.Detail.Metadata>
            }
          />
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser url={url} />
          <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action.CopyToClipboard
            title="Copy Markdown Link"
            content={markdownLink(title, url)}
            shortcut={shortcut("c", true)}
          />
          <Action.CopyToClipboard title="Copy Title" content={title} />
          <ActionPanel.Section>
            <Action
              title={detail ? "Hide Details" : "Show Details"}
              icon={Icon.AppWindowSidebarRight}
              shortcut={shortcut("d")}
              onAction={toggle}
            />
            <QuickSaveAction onSaved={refresh} />
            <RefreshAction refresh={refresh} />
            <WebAction />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action title="Delete Bookmark" icon={Icon.Trash} style={Action.Style.Destructive} onAction={remove} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
