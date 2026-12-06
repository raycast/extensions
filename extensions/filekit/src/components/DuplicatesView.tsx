import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, dirname } from "node:path";
import { useRef, useState } from "react";
import { removeItems, type RemoveMode } from "../lib/actions/organize-flows";
import { tildePath } from "../lib/actions/paths";
import { chooseKeeper, type DuplicateGroup, findDuplicates, type KeeperRule } from "../lib/analyze/duplicates";
import { formatBytes } from "../lib/archive/entries";
import { showFailure } from "../lib/feedback";
import type { Preferences } from "../lib/prefs";

export function DuplicatesView({ root, prefs }: { root: string; prefs: Preferences }) {
  const [phase, setPhase] = useState("Scanning…");
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (dir: string) =>
      findDuplicates(dir, {
        signal: abortable.current?.signal,
        onPhase: (p, done, total) =>
          setPhase(
            p === "scanning"
              ? `Scanning… ${done.toLocaleString()} items`
              : p === "comparing"
                ? `Comparing ${total} files…`
                : `Checking contents ${done} of ${total}…`,
          ),
      }),
    [root],
    { abortable, onError: () => undefined },
  );
  const [keeperRule, setKeeperRule] = useState<KeeperRule>("oldest");
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const groups = data?.groups ?? [];
  const wasted = groups.reduce((a, g) => a + g.wasted, 0);

  const keeperOf = (g: DuplicateGroup) => overrides[g.hash] ?? chooseKeeper(g, keeperRule).path;
  const othersOf = (g: DuplicateGroup) => g.files.filter((f) => f.path !== keeperOf(g));

  async function remove(gs: DuplicateGroup[], mode: RemoveMode) {
    const paths = gs.flatMap((g) => othersOf(g).map((f) => f.path));
    const bytes = gs.reduce((a, g) => a + g.size * othersOf(g).length, 0);
    try {
      if (await removeItems(paths, mode, prefs, bytes)) revalidate();
    } catch (e) {
      await showFailure(e);
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Duplicates in ${basename(root)}`}
      searchBarPlaceholder={
        isLoading ? phase : `${groups.length} sets of duplicates · ${formatBytes(wasted)} could be freed`
      }
      searchBarAccessory={
        <List.Dropdown tooltip="Which copy to keep" value={keeperRule} onChange={(v) => setKeeperRule(v as KeeperRule)}>
          <List.Dropdown.Item value="oldest" title="Keep the Oldest" />
          <List.Dropdown.Item value="newest" title="Keep the Newest" />
          <List.Dropdown.Item value="shortest-path" title="Keep the Shortest Path" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={{ source: "find-duplicates.png" }}
        title={error ? "Couldn't finish the scan" : "No duplicates"}
        description={error?.message ?? `No two files in ${tildePath(root)} have the same contents.`}
      />
      {groups.map((g) => (
        <List.Section
          key={g.hash}
          title={`${g.files.length} copies · ${formatBytes(g.size)} each`}
          subtitle={`${formatBytes(g.wasted)} extra`}
        >
          {g.files.map((f) => {
            const keep = f.path === keeperOf(g);
            return (
              <List.Item
                key={f.path}
                title={basename(f.path)}
                subtitle={tildePath(dirname(f.path))}
                icon={{ fileIcon: f.path }}
                quickLook={{ path: f.path }}
                accessories={[
                  keep
                    ? { tag: { value: "Keep", color: Color.Green } }
                    : { tag: { value: "Copy", color: Color.SecondaryText } },
                  { date: new Date(f.mtimeMs), tooltip: "Modified" },
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title={`This set (${g.files.length - 1} extra)`}>
                      <Action
                        title="Move Extra Copies to Trash"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={() => remove([g], "trash")}
                      />
                      <Action
                        title="Move Extra Copies to Review Folder"
                        icon={Icon.Tray}
                        onAction={() => remove([g], "review")}
                      />
                      {!keep && (
                        <Action
                          title="Keep This Copy Instead"
                          icon={Icon.CheckCircle}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
                          onAction={() => setOverrides((o) => ({ ...o, [g.hash]: f.path }))}
                        />
                      )}
                    </ActionPanel.Section>
                    <ActionPanel.Section title={`All ${groups.length} sets`}>
                      <Action
                        title="Move All Extra Copies to Review Folder"
                        icon={Icon.Tray}
                        onAction={() => remove(groups, "review")}
                      />
                      <Action
                        title="Move All Extra Copies to Trash"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={() => remove(groups, "trash")}
                      />
                    </ActionPanel.Section>
                    <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                    <Action.ShowInFinder path={f.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
                    <Action.CopyToClipboard
                      title="Copy Path"
                      content={f.path}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
