import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, List, showHUD, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { bar } from "../../lib/analyze/folder";
import { formatBytes } from "../../lib/archive/entries";
import { showFailure } from "../../lib/feedback";
import { goToFolder } from "../../lib/macos/finder";
import { ejectVolume, listVolumes } from "../../lib/macos/volumes";
import type { Preferences } from "../../lib/prefs";
import { AnalyzeView } from "../AnalyzeView";

/** Mounted drives with free space, plus open, analyze and eject. */
export function DrivesView({ prefs }: { prefs: Preferences }) {
  const { data, isLoading, revalidate } = usePromise(listVolumes);
  return (
    <List searchBarPlaceholder="Search drives…" isLoading={isLoading}>
      {(data ?? []).map((v) => {
        const used = v.total ? (v.total - v.free) / v.total : 0;
        return (
          <List.Item
            key={v.path + v.name}
            title={v.name}
            subtitle={`${bar(used, 14)} ${formatBytes(v.free)} free of ${formatBytes(v.total)}`}
            icon={{
              source: v.internal ? Icon.HardDrive : Icon.Eject,
              tintColor: used > 0.9 ? Color.Red : Color.PrimaryText,
            }}
            accessories={[...(v.readOnly ? [{ tag: "Read-only" }] : []), { text: v.fileSystem }]}
            actions={
              <ActionPanel>
                <Action
                  title="Open in Finder"
                  icon={Icon.Finder}
                  onAction={() => goToFolder(v.path, true).catch(showFailure)}
                />
                <Action.Push
                  title="Analyze"
                  icon={{ source: "analyze-folder.png" }}
                  target={<AnalyzeView root={v.path} prefs={prefs} />}
                />
                {v.ejectable && (
                  <Action
                    title="Eject"
                    icon={Icon.Eject}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onAction={async () => {
                      if (
                        !(await confirmAlert({
                          title: `Eject “${v.name}”?`,
                          message: "Make sure nothing is copying to or from it.",
                          primaryAction: { title: "Eject", style: Alert.ActionStyle.Destructive },
                        }))
                      )
                        return;
                      try {
                        await ejectVolume(v.path);
                        await showHUD(`Ejected “${v.name}”`);
                        revalidate();
                      } catch (e) {
                        await showFailure(e, `Couldn't eject “${v.name}”`);
                      }
                    }}
                  />
                )}
                <Action.CopyToClipboard title="Copy Path" content={v.path} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
