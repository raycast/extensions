import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  closeMainWindow,
  environment,
  getFrontmostApplication,
  confirmAlert,
  getApplications,
  Icon,
  Keyboard,
  List,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { writeFile } from "node:fs/promises";
import { homedir, platform } from "os";
import { join } from "path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { useRef, useState } from "react";
import { parseKeyChord } from "./key-chord";
import { showFailureToast, usePromise } from "@raycast/utils";
import { distinctCategories, generateId, loadShortcuts, saveShortcuts } from "./data";
import { swapPinnedShortcuts } from "./schema";
import { MenuShortcuts } from "./browse-menu-shortcuts";
import { SpecialKeyMenu } from "./special-key-menu";
import { ShortcutRow } from "./shortcut-row";
import { ShortcutForm } from "./form-shortcut";
import { ImportForm } from "./import";

import { UNCATEGORIZED } from "./types";
import type { Shortcut } from "./types";

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const isSearching = searchText.trim().length > 0;
  const [filter, setFilter] = useState<string>("all");
  const { isLoading, data: shortcutsData, error, revalidate } = usePromise(loadShortcuts);
  const shortcuts = shortcutsData ?? [];

  const categories = distinctCategories(shortcuts);
  const tagOptions = collectTags(shortcuts);

  const reload = revalidate;
  const isMac = platform() === "darwin";
  const { data: appIcons } = usePromise(loadAppIcons, [], { execute: isMac });

  const { data: activeApp, isLoading: loadingActiveApp } = usePromise(
    async () => getFrontmostApplication().catch(() => undefined),
    [],
    { execute: isMac }
  );
  const waitingForActiveApp = isMac && loadingActiveApp;
  const running = useRef(false);
  async function runShortcut(chord: NonNullable<ReturnType<typeof parseKeyChord>>) {
    if (!activeApp?.bundleId || running.current) return;
    running.current = true;
    try {
      await closeMainWindow();
      const { stdout } = await promisify(execFile)(
        "/usr/bin/osascript",
        [
          "-l",
          "JavaScript",
          join(environment.assetsPath, "run-key-chord.js"),
          activeApp.bundleId,
          JSON.stringify(chord),
        ],
        { timeout: 10000 }
      );
      if (stdout.trim()) await showHUD(stdout.trim());
    } catch (error) {
      await showFailureToast(error, { title: "Could not run shortcut" });
    } finally {
      running.current = false;
    }
  }

  const visible =
    filter === "all"
      ? shortcuts
      : filter.startsWith("cat:")
        ? shortcuts.filter((s) => s.category === filter.slice(4))
        : shortcuts.filter((s) => (s.tags ?? []).includes(filter.slice(4)));

  const filterDropdown = (
    <List.Dropdown tooltip="Filter by category or tag" value={filter} onChange={setFilter}>
      <List.Dropdown.Item key="all" value="all" title="All shortcuts" />
      {categories.length > 0 && (
        <List.Dropdown.Section title="Categories">
          {categories.map((c) => (
            <List.Dropdown.Item key={`cat:${c}`} value={`cat:${c}`} title={c} />
          ))}
        </List.Dropdown.Section>
      )}
      {tagOptions.length > 0 && (
        <List.Dropdown.Section title="Tags">
          {tagOptions.map((t) => (
            <List.Dropdown.Item key={`tag:${t}`} value={`tag:${t}`} title={t} />
          ))}
        </List.Dropdown.Section>
      )}
    </List.Dropdown>
  );

  const isActive = (s: Shortcut) => !!activeApp?.bundleId && s.category?.toLowerCase() === activeApp.name.toLowerCase();
  const active = visible.filter(isActive);
  const remaining = visible.filter((s) => !isActive(s));
  const pinned = remaining.filter((s) => s.pinned);
  const sections = [
    ...(active.length ? [{ key: "active", title: "Active App", items: active }] : []),
    ...(pinned.length ? [{ key: "pinned", title: "Pinned", items: pinned }] : []),
    ...groupByCategory(remaining.filter((s) => !s.pinned)).map(({ category, items }) => ({
      key: `cat:${category}`,
      title: undefined,
      items,
    })),
  ];

  return (
    <List
      isLoading={isLoading || waitingForActiveApp}
      searchBarPlaceholder={`Search shortcuts (${isMac ? "⌘S" : "Ctrl+Shift+K"} to insert a special key)`}
      searchText={searchText}
      searchBarAccessory={filterDropdown}
      filtering
      onSearchTextChange={setSearchText}
    >
      {error ? (
        <List.EmptyView
          title="Could Not Load Shortcuts"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : waitingForActiveApp || (isLoading && !shortcutsData) ? null : shortcuts.length === 0 ? (
        <List.EmptyView
          title="No shortcuts yet"
          description="Add your first custom shortcut"
          actions={
            <ActionPanel>
              <Action.Push
                title="Add Shortcut"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<ShortcutForm navigationTitle="Add Shortcut" mutate={reload} />}
              />
              <Action.Push title="Import from JSON…" icon={Icon.Upload} target={<ImportForm mutate={reload} />} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {sections.map(({ key, title, items }) => (
            <List.Section key={key} title={title}>
              {items.map((s, index) => {
                const chord = key === "active" ? parseKeyChord(s.keys) : undefined;
                return (
                  <ShortcutRow
                    key={s.id}
                    shortcut={s}
                    icon={appIcons?.get(s.category ?? UNCATEGORIZED)}
                    actions={
                      <ActionPanel>
                        {chord && (
                          <Action
                            title="Send Shortcut to Active App"
                            icon={Icon.Play}
                            onAction={() => runShortcut(chord)}
                          />
                        )}
                        <Action.Push
                          title="Edit Shortcut"
                          icon={Icon.Pencil}
                          shortcut={Keyboard.Shortcut.Common.Edit}
                          target={<ShortcutForm navigationTitle="Edit Shortcut" existing={s} mutate={reload} />}
                        />
                        {key === "active" && activeApp && (
                          <Action.Push
                            title="Browse App Menu Shortcuts"
                            icon={Icon.List}
                            shortcut={appActionShortcut("b")}
                            target={
                              <MenuShortcuts
                                navigationTitle={`${activeApp.name} Menu Shortcuts`}
                                activeApp={activeApp}
                              />
                            }
                            onPop={reload}
                          />
                        )}
                        <Action.Push
                          title="Add Shortcut"
                          icon={Icon.Plus}
                          shortcut={Keyboard.Shortcut.Common.New}
                          target={<ShortcutForm navigationTitle="Add Shortcut" mutate={reload} />}
                        />
                        <Action
                          title="Duplicate Shortcut"
                          icon={Icon.Duplicate}
                          shortcut={Keyboard.Shortcut.Common.Duplicate}
                          onAction={() => duplicateShortcut(s, reload)}
                        />
                        <Action
                          title={s.pinned ? "Unpin Shortcut" : "Pin Shortcut"}
                          icon={s.pinned ? Icon.PinDisabled : Icon.Pin}
                          shortcut={appActionShortcut("p")}
                          onAction={() => togglePin(s.id, reload)}
                        />
                        {key === "pinned" && !isSearching && index > 0 && (
                          <Action
                            title="Move Pin Earlier"
                            icon={Icon.ArrowUp}
                            shortcut={appActionShortcut("arrowUp")}
                            onAction={() => movePin(s.id, items[index - 1].id, reload)}
                          />
                        )}
                        {key === "pinned" && !isSearching && index + 1 < items.length && (
                          <Action
                            title="Move Pin Later"
                            icon={Icon.ArrowDown}
                            shortcut={appActionShortcut("arrowDown")}
                            onAction={() => movePin(s.id, items[index + 1].id, reload)}
                          />
                        )}
                        <Action
                          title="Delete Shortcut"
                          icon={Icon.Trash}
                          shortcut={{
                            macOS: { key: "backspace", modifiers: ["opt", "cmd"] },
                            Windows: { key: "delete", modifiers: ["shift"] },
                          }}
                          style={Action.Style.Destructive}
                          onAction={() => deleteShortcut(s.id, s.title, reload)}
                        />
                        <SpecialKeyMenu onInsert={(key) => setSearchText((query) => query + key)} />
                        <ActionPanel.Section title="Data">
                          <Action.Push
                            title="Import from JSON…"
                            icon={Icon.Upload}
                            target={<ImportForm mutate={reload} />}
                          />
                          <Action
                            title="Copy All as Markdown"
                            icon={Icon.Clipboard}
                            onAction={() => copyAllAsMarkdown(shortcuts)}
                          />
                          <Action
                            title="Export to ~/Downloads"
                            icon={Icon.Download}
                            onAction={() => exportToDownloads(shortcuts)}
                          />
                          <Action
                            title="Delete All Shortcuts"
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            onAction={() => deleteAllShortcuts(reload)}
                          />
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          ))}
        </>
      )}
    </List>
  );
}

function appActionShortcut(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return { macOS: { modifiers: ["opt", "cmd"], key }, Windows: { modifiers: ["ctrl", "shift"], key } };
}

async function loadAppIcons() {
  const apps = await getApplications();
  return new Map(apps.map((app) => [app.name, { fileIcon: app.path }]));
}

function collectTags(items: Shortcut[]): string[] {
  const set = new Set<string>();
  for (const s of items) for (const t of s.tags ?? []) set.add(t);
  return [...set].sort();
}

function groupByCategory(items: Shortcut[]): { category: string; items: Shortcut[] }[] {
  const map = new Map<string, Shortcut[]>();
  for (const s of items) {
    const cat = s.category ?? UNCATEGORIZED;
    const list = map.get(cat);
    if (list) list.push(s);
    else map.set(cat, [s]);
  }
  const uncategorized = map.get(UNCATEGORIZED);
  map.delete(UNCATEGORIZED);
  const groups = [...map.entries()].map(([category, list]) => ({ category, items: list }));
  if (uncategorized) groups.unshift({ category: UNCATEGORIZED, items: uncategorized });
  return groups;
}

async function movePin(id: string, neighborId: string, reload: () => void) {
  const items = await loadShortcuts();
  const reordered = swapPinnedShortcuts(items, id, neighborId);
  if (reordered === items) return;
  await saveShortcuts(reordered);
  reload();
}

async function togglePin(id: string, reload: () => void) {
  const items = await loadShortcuts();
  const shortcut = items.find((s) => s.id === id);
  if (!shortcut) return;
  shortcut.pinned = !shortcut.pinned;
  await saveShortcuts(items);
  reload();
  await showToast({ style: Toast.Style.Success, title: shortcut.pinned ? "Shortcut pinned" : "Shortcut unpinned" });
}

async function duplicateShortcut(s: Shortcut, reload: () => void) {
  const items = await loadShortcuts();
  items.push({ ...s, id: generateId(), pinned: undefined, source: undefined, sourceFile: undefined });
  await saveShortcuts(items);
  reload();
  showToast({ style: Toast.Style.Success, title: `Duplicated ${s.title}` });
}

async function deleteShortcut(id: string, title: string, reload: () => void) {
  const confirmed = await confirmAlert({
    title: `Delete "${title}"?`,
    message: "This cannot be undone.",
    primaryAction: { style: Alert.ActionStyle.Destructive, title: "Delete" },
  });
  if (!confirmed) return;
  const items = await loadShortcuts();
  const idx = items.findIndex((s) => s.id === id);
  if (idx >= 0) items.splice(idx, 1);
  await saveShortcuts(items);
  reload();
  showToast({ style: Toast.Style.Success, title: "Shortcut deleted" });
}

async function deleteAllShortcuts(reload: () => void) {
  const confirmed = await confirmAlert({
    title: "Delete all shortcuts?",
    message: "This cannot be undone.",
    primaryAction: { style: Alert.ActionStyle.Destructive, title: "Delete All" },
  });
  if (!confirmed) return;
  await saveShortcuts([]);
  reload();
  showToast({ style: Toast.Style.Success, title: "All shortcuts deleted" });
}

async function exportToDownloads(items: Shortcut[]) {
  const timestamp = new Date().toISOString().replace(/:/g, "-");
  const path = join(homedir(), "Downloads", `shortcuts-${timestamp}.json`);
  const json = JSON.stringify(items, null, 2);
  try {
    await writeFile(path, json, { flag: "wx" });
  } catch (error) {
    await showFailureToast(error, { title: "Could not export shortcuts" });
    return;
  }
  try {
    await Clipboard.copy(json);
  } catch (error) {
    await showFailureToast(error, { title: `Saved to ${path}, but clipboard copy failed` });
    return;
  }
  await showHUD(`Exported ${items.length} shortcuts to ${path}`);
}

async function copyAllAsMarkdown(items: Shortcut[]) {
  try {
    await Clipboard.copy(toMarkdown(items));
  } catch (error) {
    await showFailureToast(error, { title: "Could not copy Markdown" });
    return;
  }
  await showToast({
    style: Toast.Style.Success,
    title: `Copied ${items.length} ${items.length === 1 ? "shortcut" : "shortcuts"} as Markdown`,
  });
}

function toMarkdown(items: Shortcut[]): string {
  if (items.length === 0) return "No shortcuts.";
  return items
    .map((s) => {
      const bits = [s.category ?? UNCATEGORIZED, ...(s.tags ?? [])];
      const suffix = bits.length > 0 ? ` _(${bits.join(", ")})_` : "";
      return `- **${s.title}**: \`${s.keys}\`${suffix}`;
    })
    .join("\n");
}
