import { Action, ActionPanel, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { bookmarkPost, Post, removeBookmark, TOKEN_SETTINGS_URL } from "../lib/api";
import { postLink } from "../lib/format";

interface Props {
  post: Post;
  isBookmarked?: boolean;
  isShowingDetail?: boolean;
  onToggleDetail?: () => void;
  onChanged?: () => void;
}

export function PostActions({ post, isBookmarked, isShowingDetail, onToggleDetail, onChanged }: Props) {
  async function save() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Bookmarking" });
    try {
      await bookmarkPost(post.id);
      toast.style = Toast.Style.Success;
      toast.title = "Saved to your daily.dev bookmarks";
      onChanged?.();
    } catch (error) {
      toast.hide();
      await showFailureToast(error, { title: "Could not bookmark the post" });
    }
  }

  async function remove() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Removing bookmark" });
    try {
      await removeBookmark(post.id);
      toast.style = Toast.Style.Success;
      toast.title = "Bookmark removed";
      onChanged?.();
    } catch (error) {
      toast.hide();
      await showFailureToast(error, { title: "Could not remove the bookmark" });
    }
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.OpenInBrowser title={post.url ? "Open Article" : "Open Post"} url={postLink(post)} />
        <Action.OpenInBrowser
          title="Open Discussion"
          icon={Icon.Bubble}
          url={post.commentsPermalink}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "d" },
            Windows: { modifiers: ["ctrl", "shift"], key: "d" },
          }}
        />
        {onToggleDetail && (
          <Action
            title={isShowingDetail ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "i" }, Windows: { modifiers: ["ctrl"], key: "i" } }}
            onAction={onToggleDetail}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {isBookmarked ? (
          <Action
            title="Remove Bookmark"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={remove}
          />
        ) : (
          <Action
            title="Bookmark"
            icon={Icon.Bookmark}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
            onAction={save}
          />
        )}
        <Action.CopyToClipboard
          title="Copy Article Link"
          content={postLink(post)}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.CopyToClipboard
          title="Copy Discussion Link"
          content={post.commentsPermalink}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "l" },
            Windows: { modifiers: ["ctrl", "shift"], key: "l" },
          }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Manage API Tokens" icon={Icon.Key} url={TOKEN_SETTINGS_URL} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
