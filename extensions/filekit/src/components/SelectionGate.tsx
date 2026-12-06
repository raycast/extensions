import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactNode } from "react";
import { describeError, isFileKitError } from "../lib/errors";
import { getSelection } from "../lib/finder/selection";
import { getTargetFolder } from "../lib/finder/target";
import { getPrefs } from "../lib/prefs";

async function loadSelection(fallbackToFolder: boolean): Promise<{ paths: string[]; usedFolder: boolean }> {
  try {
    return { paths: await getSelection(), usedFolder: false };
  } catch (error) {
    if (fallbackToFolder && isFileKitError(error) && error.code === "selection-empty") {
      return { paths: [(await getTargetFolder(getPrefs().defaultFolder)).path], usedFolder: true };
    }
    throw error;
  }
}

/**
 * Loads the Finder selection and renders children with it. With nothing selected it explains what to
 * do, or with `fallbackToFolder` it uses the folder of the front Finder window instead.
 */
export function SelectionGate({
  children,
  fallbackToFolder = false,
}: {
  children: (paths: string[], usedFolder: boolean) => ReactNode;
  fallbackToFolder?: boolean;
}) {
  // Errors are shown in the empty view below, so skip usePromise's default failure toast.
  const { data, isLoading, error, revalidate } = usePromise(loadSelection, [fallbackToFolder], {
    onError: () => undefined,
  });
  if (error) {
    const { title, message } = describeError(error);
    const empty = isFileKitError(error) && error.code === "selection-empty";
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.Finder, tintColor: empty ? Color.SecondaryText : Color.Orange }}
          title={title}
          description={
            empty
              ? "Select files or folders in Finder, then run this command again (or press ↵ to check again)."
              : message
          }
          actions={
            <ActionPanel>
              <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  if (isLoading || !data) {
    return <List isLoading />;
  }
  return <>{children(data.paths, data.usedFolder)}</>;
}
