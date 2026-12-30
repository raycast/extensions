import { Action, Clipboard, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

interface CopySkillContentsActionProps {
  /**
   * Full SKILL.md content. When provided, the action copies it instantly.
   * Used by views that already have the content loaded (e.g. the detail view).
   */
  content?: string;
  /**
   * Loader used to fetch the content on demand when it is not already loaded
   * (e.g. list items). Should resolve to the full SKILL.md content, or
   * `undefined` if no content could be found.
   */
  loadContent?: () => Promise<string | undefined>;
}

/**
 * Copies the full SKILL.md content (frontmatter + body) to the clipboard so it
 * can be pasted into an AI assistant without installing the skill. Copies
 * instantly when `content` is preloaded; otherwise fetches it on demand while
 * showing progress and failure toasts.
 */
export function CopySkillContentsAction({ content, loadContent }: CopySkillContentsActionProps) {
  if (content) {
    return (
      <Action.CopyToClipboard
        title="Copy Skill Contents"
        content={content}
        icon={Icon.CopyClipboard}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
    );
  }

  if (!loadContent) return null;

  const load = loadContent;

  async function handleCopy() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Fetching SKILL.md…" });
    try {
      const fetched = await load();
      if (!fetched?.trim()) {
        toast.style = Toast.Style.Failure;
        toast.title = "No Skill Contents Found";
        return;
      }
      await Clipboard.copy(fetched);
      toast.style = Toast.Style.Success;
      toast.title = "Copied Skill Contents to Clipboard";
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Failed to Copy Skill Contents" });
    }
  }

  return (
    <Action
      title="Copy Skill Contents"
      icon={Icon.CopyClipboard}
      shortcut={Keyboard.Shortcut.Common.Copy}
      onAction={handleCopy}
    />
  );
}
