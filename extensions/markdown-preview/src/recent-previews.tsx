import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Editor } from "./components/Editor";
import { Preview } from "./components/Preview";
import { HistoryEntry } from "./lib/history";
import { clearHistory, errorMessage, forgetPreview, loadHistory } from "./lib/raycast";

export default function RecentPreviews() {
  const { data: entries = [], isLoading, mutate, revalidate } = usePromise(loadHistory);
  // Raycast calls onPop while it renders the navigation, so refresh right after instead of during it.
  const refreshAfterPop = () => setTimeout(revalidate, 0);

  const remove = async (entry: HistoryEntry) => {
    try {
      await mutate(forgetPreview(entry.id), {
        optimisticUpdate: (current = []) => current.filter((item) => item.id !== entry.id),
      });
      await showToast({ style: Toast.Style.Success, title: "Removed from Recent Previews" });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not remove the preview",
        message: errorMessage(error),
      });
    }
  };

  const removeAll = async () => {
    const confirmed = await confirmAlert({
      title: "Clear Recent Previews?",
      message: "Every saved document is removed from this list. Your editor draft is kept.",
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await mutate(clearHistory(), { optimisticUpdate: () => [] });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not clear Recent Previews",
        message: errorMessage(error),
      });
    }
  };

  return (
    <List isLoading={isLoading} isShowingDetail={entries.length > 0} searchBarPlaceholder="Search recent previews">
      <List.EmptyView
        icon={Icon.Document}
        title={entries.length > 0 ? "No matching previews" : "No recent previews"}
        description={
          entries.length > 0
            ? "No saved document matches your search."
            : "Documents you preview with any Markdown Preview command show up here."
        }
      />
      {entries.map((entry) => (
        <List.Item
          key={entry.id}
          title={entry.title}
          icon={Icon.Document}
          keywords={[entry.markdown.slice(0, 500)]}
          accessories={[{ date: new Date(entry.previewedAt), tooltip: new Date(entry.previewedAt).toLocaleString() }]}
          detail={<List.Item.Detail markdown={entry.markdown} />}
          actions={
            <ActionPanel>
              <Action.Push
                title="Open Preview"
                icon={Icon.Eye}
                target={<Preview markdown={entry.markdown} remember={false} />}
                onPop={refreshAfterPop}
              />
              <Action.Push
                title="Edit in Editor"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<Editor initialText={entry.markdown} />}
                onPop={refreshAfterPop}
              />
              <Action.CopyToClipboard
                title="Copy Markdown"
                content={entry.markdown}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <ActionPanel.Section>
                <Action
                  title="Remove"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(entry)}
                />
                <Action
                  title="Clear All"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.RemoveAll}
                  onAction={removeAll}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
