import { Action, ActionPanel, Icon, List, closeMainWindow } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { existsSync } from "fs";
import { homedir } from "os";
import { basename } from "path";
import { findAnur, openInAnur, readRecentFolders } from "./anur";

const tilde = (p: string) => (p.startsWith(homedir()) ? "~" + p.slice(homedir().length) : p);

export default function Command() {
  const { data, isLoading } = usePromise(async () => {
    const [folders, anur] = await Promise.all([readRecentFolders(), findAnur()]);
    return { folders: folders.filter((f) => existsSync(f)), installed: Boolean(anur) };
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search recent folders">
      {data && !data.installed ? (
        <List.EmptyView
          icon={Icon.Download}
          title="Anur isn't installed"
          description="Install it with: brew install heyanurai/tap/anur"
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Anur Website" url="https://heyanur.ai" />
              <Action.CopyToClipboard title="Copy Install Command" content="brew install heyanurai/tap/anur" />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Folder}
          title="No recent folders"
          description="Folders you open in Anur show here."
        />
      )}
      {data?.installed &&
        data.folders.map((folder) => (
          <List.Item
            key={folder}
            title={basename(folder)}
            subtitle={tilde(folder)}
            icon={{ fileIcon: folder }}
            actions={
              <ActionPanel>
                <Action
                  title="Open in Anur"
                  icon={Icon.ArrowRight}
                  onAction={async () => {
                    if (await openInAnur(folder)) await closeMainWindow();
                  }}
                />
                <Action.ShowInFinder path={folder} />
                <Action.CopyToClipboard title="Copy Path" content={folder} />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}
