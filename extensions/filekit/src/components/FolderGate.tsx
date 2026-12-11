import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactNode } from "react";
import { describeError } from "../lib/errors";
import { getWorkingFolder } from "../lib/finder/working-folder";
import { getPrefs } from "../lib/prefs";

/** Resolves the folder to work on (a selected folder, else the Finder window's folder) and renders children with it. */
export function FolderGate({ children }: { children: (folder: string) => ReactNode }) {
  const { data, isLoading, error, revalidate } = usePromise(() => getWorkingFolder(getPrefs().defaultFolder), [], {
    onError: () => undefined,
  });
  if (error) {
    const { title, message } = describeError(error);
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.Finder, tintColor: Color.Orange }}
          title={title}
          description={message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  if (isLoading || !data) return <List isLoading />;
  return <>{children(data)}</>;
}
