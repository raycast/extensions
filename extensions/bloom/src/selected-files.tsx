import path from "node:path";
import { Action, ActionPanel, closeMainWindow, Icon, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fetchSelectedFiles, revealFiles } from "./lib/bloom";

export default function Command() {
  const {
    data: files,
    isLoading,
    revalidate,
  } = usePromise(fetchSelectedFiles, [], {
    onError: async (error) => {
      await showToast(Toast.Style.Failure, "Failed to fetch selected files", error.message);
    },
  });

  const allPaths = (files ?? []).join("\n");

  async function handleReveal(targetPath: string) {
    try {
      await revealFiles([targetPath]);
      await closeMainWindow();
    } catch (error) {
      await showToast(
        Toast.Style.Failure,
        "Failed to reveal in Bloom",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search selected files in Bloom...">
      {(files ?? []).map((filePath, index) => {
        const fileName = path.basename(filePath) || filePath;
        const parentDir = path.dirname(filePath);

        return (
          <List.Item
            key={`${filePath}-${index}`}
            icon={{ fileIcon: filePath }}
            title={fileName}
            subtitle={parentDir}
            actions={
              <ActionPanel>
                <ActionPanel.Section title="File">
                  <Action.CopyToClipboard title="Copy Path" content={filePath} />
                  {(files ?? []).length > 1 && (
                    <Action.CopyToClipboard
                      title={`Copy All ${(files ?? []).length} Paths`}
                      content={allPaths}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                    />
                  )}
                  <Action.Open title="Open" target={filePath} />
                  <Action.OpenWith path={filePath} shortcut={{ modifiers: ["cmd"], key: "o" }} />
                  <Action.ShowInFinder path={filePath} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
                  <Action
                    title="Reveal in Bloom"
                    icon={Icon.Eye}
                    shortcut={{ modifiers: ["cmd"], key: "b" }}
                    onAction={() => handleReveal(filePath)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}

      {!isLoading && (files ?? []).length === 0 && (
        <List.EmptyView
          icon={Icon.Document}
          title="No selected files"
          description="Select one or more items in the frontmost Bloom window."
        />
      )}
    </List>
  );
}
