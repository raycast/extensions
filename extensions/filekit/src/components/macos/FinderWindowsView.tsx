import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, dirname } from "node:path";
import { transferItems } from "../../lib/actions/flows";
import { tildePath } from "../../lib/actions/paths";
import { showFailure } from "../../lib/feedback";
import { getOpenFinderFolders, getSelection } from "../../lib/finder/selection";
import { closeFinderWindow, focusFinderWindow } from "../../lib/macos/finder";
import type { Preferences } from "../../lib/prefs";
import { AnalyzeView } from "../AnalyzeView";

/** Every open Finder window: bring one forward, close it, or move/copy the selection into it. */
export function FinderWindowsView({ prefs }: { prefs: Preferences }) {
  const { data, isLoading, revalidate } = usePromise(getOpenFinderFolders);
  const windows = data ?? [];
  const send = (dir: string, mode: "copy" | "move") =>
    getSelection()
      .then((paths) =>
        transferItems(
          paths.filter((p) => dirname(p) !== dir || mode === "copy"),
          dir,
          mode,
          prefs,
        ),
      )
      .catch(showFailure);
  return (
    <List searchBarPlaceholder="Search Finder windows…" isLoading={isLoading}>
      <List.EmptyView icon={Icon.Finder} title="No Finder windows are open" />
      {windows.map((w, i) => (
        <List.Item
          key={`${w}-${i}`}
          title={basename(w) || "/"}
          subtitle={tildePath(dirname(w))}
          icon={{ fileIcon: w }}
          accessories={i === 0 ? [{ tag: "Front" }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Bring to Front"
                icon={Icon.Window}
                onAction={() => focusFinderWindow(w).catch(showFailure)}
              />
              <Action
                title="Move Selection Here"
                icon={Icon.ArrowRight}
                shortcut={{ modifiers: ["cmd"], key: "m" }}
                onAction={() => send(w, "move")}
              />
              <Action
                title="Copy Selection Here"
                icon={Icon.CopyClipboard}
                shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                onAction={() => send(w, "copy")}
              />
              <Action.Push
                title="Analyze Folder"
                icon={{ source: "analyze-folder.png" }}
                target={<AnalyzeView root={w} prefs={prefs} />}
              />
              <Action.CopyToClipboard title="Copy Path" content={w} />
              <Action
                title="Close Window"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "w" }}
                onAction={() =>
                  closeFinderWindow(w)
                    .then(() => revalidate())
                    .catch(showFailure)
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
