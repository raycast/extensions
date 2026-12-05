import { Action, ActionPanel, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode } from "react";
import { BrowseFolder } from "./browse-folder";
import { BrowseIntent } from "./menu-bar-snapshot";
import { listShareDirectory } from "./share-dir-listing";

/** In-app browse actions for List command action panels (dropdown). */
export function ShareBrowseActions({ intent }: { intent: BrowseIntent }) {
  const { data: folders = [] } = usePromise(
    async (volumePath: string) => (await listShareDirectory(volumePath)).filter((entry) => entry.isDirectory),
    [intent.volumePath],
    { failureToastOptions: { title: "Could not read share folders" } },
  );

  const rootIntent: BrowseIntent = { ...intent, relativePath: "" };

  return (
    <>
      <Action.Push title="Browse Share" icon={Icon.List} target={<BrowseFolder intent={rootIntent} />} />
      {folders.length > 0 && (
        <ActionPanel.Submenu title="Open Folder" icon={Icon.Folder}>
          {folders.map((folder) => (
            <Action.Push
              key={folder.relativePath}
              title={folder.name}
              icon={Icon.Folder}
              target={<BrowseFolder intent={{ ...intent, relativePath: folder.relativePath }} />}
            />
          ))}
        </ActionPanel.Submenu>
      )}
    </>
  );
}

export function ShareBrowseActionsWithExtras({ intent, children }: { intent: BrowseIntent; children: ReactNode }) {
  return (
    <>
      <ShareBrowseActions intent={intent} />
      {children}
    </>
  );
}
