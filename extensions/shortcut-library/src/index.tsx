import {
  Action,
  ActionPanel,
  Alert,
  type Application,
  Clipboard,
  closeMainWindow,
  Color,
  confirmAlert,
  getApplications,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  type LaunchProps,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { writeFile } from "node:fs/promises";
import { homedir, platform } from "os";
import { join } from "path";
import { useEffect, useRef, useState } from "react";
import { runAppleScript, showFailureToast, usePromise } from "@raycast/utils";
import { distinctCategories, generateId, loadShortcuts, saveShortcuts, movePinnedShortcut } from "./data";
import { ShortcutForm } from "./form-shortcut";
import type { ShortcutDraft } from "./form-shortcut";
import { ImportForm } from "./import";
import DiscoverShortcuts from "./discover-shortcuts";
import { getActiveApplication } from "./active-app";
import { isShortcutForApp, resolveShortcutApp, shortcutAppLabel } from "./apps";
import { exportFileName } from "./exporting";
import { appendKeyToken } from "./key-input";
import { parseKeyChord } from "./key-chord";
import { keyAccessories } from "./key-display";
import { RUN_KEY_CHORD_SCRIPT } from "./scripts/run-key-chord";
import { SpecialKeyMenu } from "./special-key-menu";
import { UNCATEGORIZED } from "./types";
import type { Shortcut } from "./types";

const APP_TAG_COLOR = "#a9cfec";

export default function Command({ launchContext }: LaunchProps) {
  const isMac = platform() === "darwin";
  const { push } = useNavigation();
  const resumeDraft = (launchContext as { resumeDraft?: ShortcutDraft } | undefined)?.resumeDraft;
  const preferences = getPreferenceValues<Preferences.Index>();
  const showActiveApp = preferences.showActiveApp ?? true;
  const appDisplay = preferences.appDisplay ?? "icon";
  const appPosition = preferences.appPosition ?? "before-title";
  const tagsPlacement = preferences.tagsPlacement ?? "right";
  const tagsDisplay = preferences.tagsDisplay ?? "chip";
  const keyDisplay = preferences.keyDisplay ?? "plain";
  const keycapColor = preferences.keycapColor ?? "none";
  const sectionOrder = preferences.sectionOrder ?? "active-first";
  const [filter, setFilter] = useState<string>("all");
  const [searchText, setSearchText] = useState("");
  const isSearching = searchText.trim().length > 0;
  const running = useRef(false);
  const { isLoading, data: shortcutsData, error, revalidate } = usePromise(loadShortcuts);
  const { data: installedApps } = usePromise(async () => getApplications().catch(() => []), []);
  const {
    data: activeApp,
    isLoading: loadingActiveApp,
    revalidate: revalidateActiveApp,
  } = usePromise(async () => (isMac ? getActiveApplication() : undefined), [], {
    execute: isMac && showActiveApp,
  });
  const shortcuts = shortcutsData ?? [];
  const frontmostApp = activeApp;
  const apps = [...(installedApps ?? []), ...(frontmostApp ? [frontmostApp] : [])];
  const resumed = useRef(false);

  useEffect(() => {
    if (!resumeDraft || resumed.current) return;
    resumed.current = true;
    push(<ShortcutForm mutate={revalidate} draft={resumeDraft} />);
  }, [resumeDraft, push, revalidate]);

  const categories = distinctCategories(shortcuts);
  const tagOptions = collectTags(shortcuts);
  const tagColors = buildTagColors(shortcuts);

  const reload = () => {
    revalidate();
    if (isMac && showActiveApp) revalidateActiveApp();
  };

  const visible =
    filter === "all"
      ? shortcuts
      : filter.startsWith("cat:")
        ? shortcuts.filter((s) => s.category === filter.slice(4))
        : shortcuts.filter((s) => (s.tags ?? []).includes(filter.slice(4)));

  const activeCandidates =
    showActiveApp && frontmostApp ? visible.filter((s) => isShortcutForApp(s, frontmostApp)) : [];
  let active: Shortcut[];
  let pinned: Shortcut[];
  let unpinned: Shortcut[];
  if (sectionOrder === "pinned-first") {
    pinned = visible.filter((s) => s.pinned);
    const nonPinned = visible.filter((s) => !s.pinned);
    active = activeCandidates.filter((s) => !s.pinned);
    unpinned = active.length > 0 ? nonPinned.filter((s) => !isShortcutForApp(s, frontmostApp)) : nonPinned;
  } else {
    active = activeCandidates;
    const rest = active.length > 0 ? visible.filter((s) => !isShortcutForApp(s, frontmostApp)) : visible;
    pinned = rest.filter((s) => s.pinned);
    unpinned = rest.filter((s) => !s.pinned);
  }

  async function runShortcut(app: Application, chord: NonNullable<ReturnType<typeof parseKeyChord>>) {
    if (!app.bundleId || running.current) return;
    running.current = true;
    try {
      await closeMainWindow();
      const stdout = await runAppleScript(RUN_KEY_CHORD_SCRIPT, [app.bundleId, JSON.stringify(chord)], {
        language: "JavaScript",
        timeout: 10000,
      });
      if (stdout.trim()) await showHUD(stdout.trim());
    } catch (e) {
      await showFailureToast(e, { title: "Could not run shortcut" });
    } finally {
      running.current = false;
    }
  }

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

  const grouped = groupByCategory(unpinned);

  const activePinned = active.filter((s) => s.pinned);

  function moveNeighbors(s: Shortcut) {
    if (isSearching || !s.pinned) return {};
    const peers = pinned.some((item) => item.id === s.id) ? pinned : activePinned;
    const index = peers.findIndex((item) => item.id === s.id);
    if (index < 0) return {};
    return {
      prevId: index > 0 ? peers[index - 1].id : undefined,
      nextId: index + 1 < peers.length ? peers[index + 1].id : undefined,
    };
  }

  function renderShortcut(s: Shortcut) {
    const activeShortcut = Boolean(showActiveApp && frontmostApp && isShortcutForApp(s, frontmostApp));
    const chord = activeShortcut ? parseKeyChord(s.keys) : undefined;
    const { prevId: pinnedPrevId, nextId: pinnedNextId } = moveNeighbors(s);
    const app = resolveShortcutApp(s, apps);
    const appLabel = shortcutAppLabel(s, app);
    const showApp = Boolean(appLabel && appDisplay !== "none");
    const showAppIcon = appDisplay === "icon-text" || appDisplay === "icon";
    const showAppText = appDisplay === "icon-text" || appDisplay === "text";
    const showLeftIcon = showApp && appPosition === "before-title" && showAppIcon && app;
    const tagsText = (s.tags ?? []).join(" · ");
    const leftSubtitleParts = [
      showApp && appPosition === "before-title" && showAppText ? appLabel : undefined,
      tagsPlacement === "left" && tagsText ? tagsText : undefined,
    ].filter((part): part is string => Boolean(part));
    const leftSubtitle = leftSubtitleParts.length > 0 ? leftSubtitleParts.join(" · ") : undefined;
    const rightTags =
      tagsPlacement === "left" || (s.tags ?? []).length === 0
        ? []
        : tagsDisplay === "text"
          ? [{ text: { value: tagsText, color: Color.SecondaryText } }]
          : tagAccessories(s, tagColors);
    const rightAccessory =
      showApp && appPosition !== "before-title" && (!showAppIcon || showAppText || app)
        ? {
            ...(showAppText ? { tag: { value: appLabel, color: APP_TAG_COLOR } } : {}),
            ...(showAppIcon && app ? { icon: { fileIcon: app.path } } : {}),
            tooltip: appLabel,
          }
        : undefined;

    return (
      <List.Item
        key={s.id}
        title={s.title}
        subtitle={leftSubtitle}
        icon={showLeftIcon && app && appLabel ? { value: { fileIcon: app.path }, tooltip: appLabel } : undefined}
        keywords={[s.keys, s.title, s.category ?? "", s.app ?? "", ...(s.tags ?? [])]}
        accessories={[
          ...(s.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : []),
          ...(appPosition === "before-tags" && rightAccessory ? [rightAccessory] : []),
          ...rightTags,
          ...(appPosition === "after-tags" && rightAccessory ? [rightAccessory] : []),
          ...keyAccessories(s.keys, keyDisplay, keycapColor),
        ]}
        actions={
          <ActionPanel>
            <Action.Push
              title="Add Shortcut"
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              target={<ShortcutForm mutate={reload} />}
            />
            {chord && frontmostApp?.bundleId && (
              <Action
                title="Send Shortcut to Active App"
                icon={Icon.ArrowNe}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "return" },
                  Windows: { modifiers: ["ctrl"], key: "return" },
                }}
                onAction={() => runShortcut(frontmostApp, chord)}
              />
            )}
            <Action.Push
              title="Edit Shortcut"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={<ShortcutForm existing={s} mutate={reload} />}
            />
            <Action
              title={s.pinned ? "Unpin Shortcut" : "Pin Shortcut"}
              icon={s.pinned ? Icon.PinDisabled : Icon.Pin}
              shortcut={appActionShortcut("p")}
              onAction={() => runStorageAction("Could not update pin", () => togglePin(s.id, reload))}
            />
            {pinnedPrevId && (
              <Action
                // eslint-disable-next-line @raycast/prefer-title-case -- "Up" is the final word, matching Raycast Quicklinks "Move Up".
                title="Move Pin Up"
                icon={Icon.ArrowUp}
                shortcut={movePinShortcut("arrowUp")}
                onAction={() => runStorageAction("Could not move pin", () => movePin(s.id, pinnedPrevId, reload))}
              />
            )}
            {pinnedNextId && (
              <Action
                title="Move Pin Down"
                icon={Icon.ArrowDown}
                shortcut={movePinShortcut("arrowDown")}
                onAction={() => runStorageAction("Could not move pin", () => movePin(s.id, pinnedNextId, reload))}
              />
            )}
            <Action
              title="Duplicate Shortcut"
              icon={Icon.Duplicate}
              shortcut={Keyboard.Shortcut.Common.Duplicate}
              onAction={() => runStorageAction("Could not duplicate shortcut", () => duplicateShortcut(s, reload))}
            />
            <Action
              title="Delete Shortcut"
              icon={Icon.Trash}
              shortcut={{
                macOS: { key: "x", modifiers: ["ctrl"] },
                Windows: { key: "delete", modifiers: ["shift"] },
              }}
              style={Action.Style.Destructive}
              onAction={() =>
                runStorageAction("Could not delete shortcut", () => deleteShortcut(s.id, s.title, reload))
              }
            />
            <ActionPanel.Section title="Library">
              {isMac && (
                <Action.Push
                  title="Discover Shortcuts"
                  icon={Icon.Compass}
                  shortcut={appActionShortcut("b")}
                  target={<DiscoverShortcuts onChanged={reload} navigationTitle="Discover Shortcuts" />}
                />
              )}
              <Action.Push title="Import from JSON…" icon={Icon.Download} target={<ImportForm mutate={reload} />} />
              <SpecialKeyMenu onInsert={(key) => setSearchText((query) => appendKeyToken(query, key))} />
              <Action
                title="Copy All as Markdown"
                icon={Icon.Clipboard}
                onAction={() => copyAllAsMarkdown(shortcuts)}
              />
              <Action
                title="Export to ~/Downloads"
                icon={Icon.SaveDocument}
                onAction={() => exportToDownloads(shortcuts)}
              />
              <Action
                title={`Delete Category "${s.category ?? UNCATEGORIZED}"`}
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() =>
                  runStorageAction("Could not delete category", () =>
                    deleteCategory(s.category ?? UNCATEGORIZED, reload)
                  )
                }
              />
              <Action
                title="Delete All Shortcuts"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => runStorageAction("Could not delete shortcuts", () => deleteAllShortcuts(reload))}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  const activeSection =
    active.length > 0 && frontmostApp ? (
      <List.Section key="__active" title={`Active App · ${frontmostApp.name}`} subtitle={`${active.length}`}>
        {active.map((s) => renderShortcut(s))}
      </List.Section>
    ) : null;

  const pinnedSection =
    pinned.length > 0 ? (
      <List.Section key="__pinned" title="Pinned" subtitle={`${pinned.length}`}>
        {pinned.map((s) => renderShortcut(s))}
      </List.Section>
    ) : null;

  return (
    <List
      isLoading={isLoading || loadingActiveApp}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
      searchBarPlaceholder="Search shortcuts... (keys, title, or tag)"
      searchBarAccessory={filterDropdown}
    >
      {error ? (
        <List.EmptyView
          title="Could Not Load Shortcuts"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : isLoading || loadingActiveApp ? null : shortcuts.length === 0 ? (
        <List.EmptyView
          title="No shortcuts yet"
          description="Add your first custom shortcut"
          actions={
            <ActionPanel>
              <Action.Push
                title="Add Shortcut"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<ShortcutForm mutate={reload} />}
              />
              <Action.Push title="Import from JSON…" icon={Icon.Download} target={<ImportForm mutate={reload} />} />
              {isMac && (
                <Action.Push
                  title="Discover Shortcuts"
                  icon={Icon.Compass}
                  target={<DiscoverShortcuts onChanged={reload} navigationTitle="Discover Shortcuts" />}
                />
              )}
            </ActionPanel>
          }
        />
      ) : (
        <>
          {sectionOrder === "pinned-first" && pinnedSection}
          {sectionOrder === "pinned-first" && activeSection}
          {sectionOrder === "active-first" && activeSection}
          {sectionOrder === "active-first" && pinnedSection}
          {grouped.map(({ category, items }) => (
            <List.Section key={category} title={category} subtitle={`${items.length}`}>
              {items.map((s) => renderShortcut(s))}
            </List.Section>
          ))}
          <List.Item
            title="＋ Add Shortcut"
            actions={
              <ActionPanel>
                <Action.Push
                  title="Add Shortcut"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={<ShortcutForm mutate={reload} />}
                />
              </ActionPanel>
            }
          />
        </>
      )}
    </List>
  );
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
  return [...map.entries()]
    .map(([category, list]) => ({ category, items: list }))
    .sort((a, b) =>
      a.category === UNCATEGORIZED ? -1 : b.category === UNCATEGORIZED ? 1 : a.category.localeCompare(b.category)
    );
}

const TAG_PASTELS: string[] = ["#f6c6d0", "#f9d3a3", "#b5e0b5", "#a9cfec", "#d6c3ec", "#f2b8b0", "#bcd9d8"];

function buildTagColors(items: Shortcut[]): Map<string, string> {
  const tags = [...new Set(items.flatMap((s) => s.tags ?? []))].sort();
  const map = new Map<string, string>();
  tags.forEach((t, i) => map.set(t, TAG_PASTELS[i % TAG_PASTELS.length]));
  return map;
}

function tagAccessories(s: Shortcut, colors: Map<string, string>): { tag: { value: string; color: string } }[] {
  return (s.tags ?? []).map((t) => ({ tag: { value: t, color: colors.get(t) ?? TAG_PASTELS[0] } }));
}

async function runStorageAction(title: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (e) {
    await showFailureToast(e, { title });
  }
}

function appActionShortcut(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return { macOS: { modifiers: ["opt", "cmd"], key }, Windows: { modifiers: ["ctrl", "shift"], key } };
}

function movePinShortcut(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return {
    macOS: { modifiers: ["opt", "shift", "cmd"], key },
    Windows: { modifiers: ["ctrl", "shift", "alt"], key },
  };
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

async function movePin(id: string, neighborId: string, reload: () => void) {
  const items = await loadShortcuts();
  const reordered = movePinnedShortcut(items, id, neighborId);
  if (reordered === items) return;
  await saveShortcuts(reordered);
  reload();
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

async function deleteCategory(category: string, reload: () => void) {
  const items = await loadShortcuts();
  const doomed = items.filter((s) => (s.category ?? UNCATEGORIZED) === category);
  if (doomed.length === 0) return;
  const confirmed = await confirmAlert({
    title: `Delete category "${category}"?`,
    message: `This will delete all ${doomed.length} shortcut${doomed.length === 1 ? "" : "s"} in "${category}". This cannot be undone.`,
    primaryAction: { style: Alert.ActionStyle.Destructive, title: "Delete Category" },
  });
  if (!confirmed) return;
  await saveShortcuts(items.filter((s) => (s.category ?? UNCATEGORIZED) !== category));
  reload();
  showToast({
    style: Toast.Style.Success,
    title: `Deleted ${doomed.length} shortcut${doomed.length === 1 ? "" : "s"} from "${category}"`,
  });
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
  const path = join(homedir(), "Downloads", exportFileName());
  const json = JSON.stringify(items, null, 2);
  try {
    await writeFile(path, json, { encoding: "utf8", flag: "wx" });
  } catch (e) {
    await showFailureToast(e, { title: "Could not export shortcuts" });
    return;
  }
  try {
    await Clipboard.copy(json);
  } catch (e) {
    await showFailureToast(e, { title: `Saved to ${path}, but clipboard copy failed` });
    return;
  }
  await showHUD(`Exported ${items.length} shortcuts to ${path}`);
}

async function copyAllAsMarkdown(items: Shortcut[]) {
  try {
    await Clipboard.copy(toMarkdown(items));
    await showToast({
      style: Toast.Style.Success,
      title: `Copied ${items.length} ${items.length === 1 ? "shortcut" : "shortcuts"} as Markdown`,
    });
  } catch (e) {
    await showFailureToast(e, { title: "Could not copy Markdown" });
  }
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
