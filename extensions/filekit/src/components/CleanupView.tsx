import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useRef, useState } from "react";
import { removeItems, type RemoveMode } from "../lib/actions/organize-flows";
import { findEmptyFolders, findLargeFiles, findOldFiles, lastUsedDates } from "../lib/analyze/cleanup";
import { formatBytes } from "../lib/archive/entries";
import { showFailure } from "../lib/feedback";
import type { Preferences } from "../lib/prefs";
import { tildePath } from "../lib/actions/paths";

type Mode = "large-100m" | "large-1g" | "large-10m" | "old-365" | "old-730" | "old-180" | "empty";

const LABELS: Record<Mode, string> = {
  "large-10m": "Large Files (10 MB+)",
  "large-100m": "Large Files (100 MB+)",
  "large-1g": "Large Files (1 GB+)",
  "old-180": "Untouched for 6 Months",
  "old-365": "Untouched for 1 Year",
  "old-730": "Untouched for 2 Years",
  empty: "Empty Folders",
};

async function run(root: string, mode: Mode, signal?: AbortSignal) {
  const opts = { signal };
  if (mode.startsWith("large")) {
    const min = { "large-10m": 10e6, "large-100m": 100e6, "large-1g": 1e9 }[mode as "large-10m"];
    return { ...(await findLargeFiles(root, min, opts)), lastUsed: new Map<string, number>() };
  }
  if (mode.startsWith("old")) {
    const days = Number(mode.split("-")[1]);
    const result = await findOldFiles(root, days, opts);
    return { ...result, lastUsed: await lastUsedDates(result.entries.slice(0, 200).map((e) => e.path)) };
  }
  return { ...(await findEmptyFolders(root, opts)), lastUsed: new Map<string, number>() };
}

/** Large, old and empty items, each with a preview and an explicit Trash or Review action. */
export function CleanupView({
  root,
  prefs,
  initialMode = "large-100m",
}: {
  root: string;
  prefs: Preferences;
  initialMode?: Mode;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    (dir: string, m: Mode) => run(dir, m, abortable.current?.signal),
    [root, mode],
    {
      abortable,
      onError: () => undefined,
    },
  );
  const entries = data?.entries ?? [];
  const total = entries.reduce((a, e) => a + (e.isDir ? 0 : e.size), 0);

  async function remove(paths: string[], how: RemoveMode, bytes?: number) {
    try {
      if (await removeItems(paths, how, prefs, bytes)) revalidate();
    } catch (e) {
      await showFailure(e);
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Clean Up ${basename(root) || "/"}`}
      searchBarPlaceholder={
        isLoading
          ? "Scanning…"
          : `${entries.length} items${mode === "empty" ? "" : ` · ${formatBytes(total)}`} in ${tildePath(root)}`
      }
      searchBarAccessory={
        <List.Dropdown tooltip="Find" value={mode} onChange={(v) => setMode(v as Mode)}>
          <List.Dropdown.Section title="Large">
            {(["large-10m", "large-100m", "large-1g"] as Mode[]).map((m) => (
              <List.Dropdown.Item key={m} value={m} title={LABELS[m]} />
            ))}
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Old">
            {(["old-180", "old-365", "old-730"] as Mode[]).map((m) => (
              <List.Dropdown.Item key={m} value={m} title={LABELS[m]} />
            ))}
          </List.Dropdown.Section>
          <List.Dropdown.Item value="empty" title={LABELS.empty} />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={{ source: "clean-up-storage.png" }}
        title={error ? "Couldn't scan the folder" : "Nothing found"}
        description={error?.message ?? `No ${LABELS[mode].toLowerCase()} in ${tildePath(root)}.`}
      />
      {entries.map((e) => {
        const used = data?.lastUsed.get(e.path);
        return (
          <List.Item
            key={e.path}
            title={e.name}
            subtitle={e.rel}
            icon={{ fileIcon: e.path }}
            quickLook={e.isDir ? undefined : { path: e.path }}
            accessories={[
              ...(used ? [{ date: new Date(used), tooltip: "Last opened" }] : []),
              ...(mode.startsWith("old") ? [{ date: new Date(e.mtimeMs), tooltip: "Modified" }] : []),
              ...(e.isDir ? [] : [{ text: formatBytes(e.size) }]),
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section title={e.name}>
                  <Action
                    title="Move to Review Folder"
                    icon={Icon.Tray}
                    onAction={() => remove([e.path], "review", e.size)}
                  />
                  <Action
                    title="Move to Trash"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => remove([e.path], "trash", e.size)}
                  />
                  <Action.ShowInFinder path={e.path} />
                  {!e.isDir && <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />}
                  <Action.CopyToClipboard title="Copy Path" content={e.path} shortcut={Keyboard.Shortcut.Common.Copy} />
                </ActionPanel.Section>
                <ActionPanel.Section title={`All ${entries.length} shown`}>
                  <Action
                    title="Move All Shown to Review Folder"
                    icon={Icon.Tray}
                    onAction={() =>
                      remove(
                        entries.map((x) => x.path),
                        "review",
                        total,
                      )
                    }
                  />
                  <Action
                    title="Move All Shown to Trash"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() =>
                      remove(
                        entries.map((x) => x.path),
                        "trash",
                        total,
                      )
                    }
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
