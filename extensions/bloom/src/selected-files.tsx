import path from "node:path";
import { Action, ActionPanel, closeMainWindow, Icon, List } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { fetchSelectedFiles, revealFiles } from "./lib/bloom";

export default function Command() {
  const {
    data: files,
    isLoading,
    error,
    revalidate,
  } = usePromise(fetchSelectedFiles, [], {
    failureToastOptions: { title: "Failed to fetch selected files" },
  });

  const allPaths = (files ?? []).join("\n");

  async function handleReveal(targetPath: string) {
    try {
      await revealFiles([targetPath]);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to reveal in Bloom" });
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

      {!isLoading && error && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to load selected files"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}

      {!isLoading && !error && (files ?? []).length === 0 && (
        <List.EmptyView
          icon={Icon.Document}
          title="No selected files"
          description="Select one or more items in the frontmost Bloom window."
        />
      )}
    </List>
  );
}
