import { Action, ActionPanel, Icon } from "@raycast/api";
import { ReactNode, useEffect, useState } from "react";
import { BrowseFolder } from "./browse-folder";
import { BrowseIntent } from "./menu-bar-snapshot";
import { ShareDirEntry, listShareDirectory } from "./share-dir-listing";

/** In-app browse actions for List command action panels (dropdown). */
export function ShareBrowseActions({ intent }: { intent: BrowseIntent }) {
  const [folders, setFolders] = useState<ShareDirEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    void listShareDirectory(intent.volumePath)
      .then((entries) => {
        if (!cancelled) setFolders(entries.filter((e) => e.isDirectory));
      })
      .catch(() => {
        if (!cancelled) setFolders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [intent.volumePath]);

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
