import {
  Action,
  ActionPanel,
  Alert,
  Application,
  Color,
  Form,
  Icon,
  List,
  Toast,
  closeMainWindow,
  confirmAlert,
  getApplications,
  openExtensionPreferences,
  open,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { useEffect, useMemo, useState } from "react";
import { appItem, readDock } from "./lib/dock";
import {
  AppItem,
  DockItem,
  Section,
  SeparatorItem,
  hasApp,
  insertAfter,
  insertSeparator,
  moveBy,
  moveTo,
  remove,
  renameSeparator,
  toSections,
} from "./lib/items";
import { formatShortcut, loadShortcuts } from "./lib/shortcuts";
import { RunningApps, isRunning, quitApp, useRunningApps } from "./lib/running";
import { Lists, useDockItems } from "./lib/use-dock-items";

const FINDER_BUNDLE_ID = "com.apple.finder";

/**
 * An unnamed separator is shown as an empty gap. Raycast drops a section header whose title is empty or only
 * whitespace, so the title is a braille blank (U+2800): it draws nothing but does not count as whitespace.
 */
const UNNAMED_SEPARATOR = "\u2800";

/** Opens the app at `path`: where it is now, which is not the saved path if it was moved since it was added. */
async function launch(app: AppItem, path: string | undefined) {
  await closeMainWindow({ clearRootSearch: true });
  if (path) {
    await open(path);
  } else if (app.bundleId) {
    // Raycast does not list the app, but Launch Services may still know where it is.
    execFile("/usr/bin/open", ["-b", app.bundleId], (error) => {
      if (error) void showToast({ style: Toast.Style.Failure, title: `Could not open ${app.name}` });
    });
  } else {
    await showToast({ style: Toast.Style.Failure, title: `${app.name} was not found`, message: app.path });
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks the app to quit and waits a moment for it to go away, so the running dot updates right away. */
async function quit(app: AppItem, refresh: () => Promise<RunningApps>) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Quitting ${app.name}…` });
  try {
    if (await quitApp(app)) {
      for (let attempt = 0; attempt < 20; attempt++) {
        await sleep(250);
        if (!isRunning(await refresh(), app)) {
          toast.style = Toast.Style.Success;
          toast.title = `Quit ${app.name}`;
          return;
        }
      }
      toast.style = Toast.Style.Failure;
      toast.title = `${app.name} is still running`;
      toast.message = "It may be waiting for you to save changes.";
    } else {
      await refresh();
      toast.style = Toast.Style.Failure;
      toast.title = `${app.name} is not running`;
    }
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Could not quit ${app.name}`;
    toast.message = String(error);
  }
}

export default function Command() {
  const { lists, isLoading, error, reload, update: updateLists, replace, snapshot } = useDockItems();
  const items = lists.all;
  const { running, refresh } = useRunningApps();

  // An app that was moved since it was added is looked up by its bundle id among the installed apps.
  const { data: installed, isLoading: isLoadingInstalled } = usePromise(getApplications, [], {
    failureToastOptions: { title: "Could not look up installed apps" },
  });
  const installedPaths = useMemo(() => {
    const paths = new Map<string, string>();
    for (const app of installed ?? []) if (app.bundleId) paths.set(app.bundleId, app.path);
    return paths;
  }, [installed]);
  /** Where the app is now, or undefined when it cannot be found. */
  function locate(app: AppItem): string | undefined {
    if (existsSync(app.path)) return app.path;
    return app.bundleId ? installedPaths.get(app.bundleId) : undefined;
  }

  // The shortcuts come from the extension's preferences, so that they can be changed.
  const [{ shortcuts, problems }] = useState(loadShortcuts);
  useEffect(() => {
    if (problems.length === 0) return;
    const [first] = problems;
    void showToast({
      style: Toast.Style.Failure,
      title:
        problems.length === 1
          ? "A shortcut setting is not usable"
          : `${problems.length} shortcut settings are not usable`,
      message: `${first.title}${first.value ? ` (${first.value})` : ""}: ${first.reason}`,
      primaryAction: { title: "Open Extension Preferences", onAction: () => void openExtensionPreferences() },
    });
  }, [problems]);
  const modeKeys = formatShortcut(shortcuts.toggleMode);
  const favoriteKeys = formatShortcut(shortcuts.toggleFavorite);

  // Two modes: favorites only, or every app. Each launch starts with the favorites, once there are any.
  const [requestedMode, setRequestedMode] = useState<"all" | "favorites">();
  const favoriteIds = new Set(lists.favorites.filter((item) => item.type === "app").map((item) => item.id));
  const favoriteCount = favoriteIds.size;
  const showAll = requestedMode ? requestedMode === "all" : favoriteCount === 0;
  // The starting mode is settled once, when the lists have loaded: favorites if there are any, else all apps.
  // After that only the user changes it, so adding the first favorite does not jump to the favorites.
  useEffect(() => {
    if (!isLoading) setRequestedMode((mode) => mode ?? (favoriteCount === 0 ? "all" : "favorites"));
  }, [isLoading]);
  // The two lists are arranged independently: each has its own order and its own separators.
  const shown = showAll ? lists.all : lists.favorites;

  // "Pick up" mode: the keyboard stand-in for dragging. One app is held until it is dropped next to another.
  const [movingId, setMovingId] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const movingIndex = movingId ? shown.findIndex((item) => item.id === movingId && item.type === "app") : -1;
  const moving = movingIndex >= 0 ? (shown[movingIndex] as AppItem) : undefined;

  // Typing searches every app, whichever mode is on, and the matches come as one plain list without groups.
  // Not while an app is being moved: then the text narrows down where to drop it, within the list on screen.
  const [searchText, setSearchText] = useState("");
  const searching = !moving && searchText.trim() !== "";
  const sections: Section[] = searching
    ? [{ key: "search", apps: lists.all.filter((item): item is AppItem => item.type === "app") }]
    : toSections(shown);

  /** A change to the list on screen, which leaves the other one as it is. */
  const onShown =
    (change: (items: DockItem[]) => DockItem[]) =>
    (current: Lists): Lists =>
      showAll ? { ...current, all: change(current.all) } : { ...current, favorites: change(current.favorites) };

  /** Changes the list on screen. Resolves to false when the change could not be saved. */
  function update(change: (items: DockItem[]) => DockItem[]) {
    return updateLists(onShown(change));
  }

  /** Makes a change that takes something away, and offers to undo it. */
  async function removeWithUndo(title: string, change: (lists: Lists) => Lists) {
    const before = snapshot();
    const saving = updateLists(change);
    // Taken before the save finishes: a change made while it is pending must also block the undo.
    const after = snapshot();
    if (!(await saving)) return;
    await showToast({
      style: Toast.Style.Success,
      title,
      primaryAction: {
        title: "Undo",
        onAction: async (toast) => {
          // Going back to the earlier lists would also throw away anything changed since.
          if (snapshot() !== after) {
            toast.style = Toast.Style.Failure;
            toast.title = "Could not undo";
            toast.message = "The list has changed since.";
            return;
          }
          if (await replace(before)) await toast.hide();
        },
      },
    });
  }

  const noFavorites = !showAll && !searching && favoriteCount === 0 && items.length > 0;

  function changeShowAll(next: boolean) {
    if (next === showAll) return;
    // The app being moved may not be in the other list.
    setMovingId(undefined);
    setRequestedMode(next ? "all" : "favorites");
  }

  async function drop(target: AppItem, where: "above" | "below") {
    if (!moving) return;
    if (!(await update((current) => moveTo(current, moving.id, target.id, where)))) return;
    setMovingId(undefined);
    setSelectedId(moving.id);
  }

  async function addNewFromDock() {
    try {
      const dock = await readDock();
      const missing = dock.filter((item): item is AppItem => item.type === "app" && !hasApp(items, item));
      if (missing.length === 0) {
        await showToast({ style: Toast.Style.Success, title: "Already up to date with the Dock" });
        return;
      }
      let added = 0;
      const saved = await updateLists((current) => {
        // Checked again on the latest list: an earlier press may have added them already.
        const fresh = missing.filter((item) => !hasApp(current.all, item));
        added = fresh.length;
        return fresh.length === 0 ? current : { ...current, all: [...current.all, ...fresh] };
      });
      if (!saved) return;
      await showToast({
        style: Toast.Style.Success,
        title:
          added === 0
            ? "Already up to date with the Dock"
            : `Added ${added} ${added === 1 ? "app" : "apps"} from the Dock`,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not read the Dock" });
    }
  }

  async function resetToDock() {
    const confirmed = await confirmAlert({
      title: "Reset to the Dock?",
      message: "Your order, separators, favorites and removed apps will be replaced with the current Dock.",
      primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      if (!(await replace({ all: await readDock(), favorites: [] }))) return;
      await showToast({ style: Toast.Style.Success, title: "Reset to the Dock" });
    } catch (error) {
      await showFailureToast(error, { title: "Could not read the Dock" });
    }
  }

  const listActions = (afterId?: string) => (
    <ActionPanel.Section title="List">
      <Action
        title={showAll ? "Show Favorites" : "Show All Apps"}
        icon={showAll ? Icon.Star : Icon.AppWindowGrid3x3}
        shortcut={shortcuts.toggleMode}
        onAction={() => changeShowAll(!showAll)}
      />
      <Action.Push
        title="Add Application…"
        icon={Icon.Plus}
        shortcut={shortcuts.addApplication}
        target={
          <AddApplication
            items={items}
            onAdd={(app) => {
              const added = appItem(app.name, app.path, app.bundleId);
              return updateLists((current) =>
                // Already added by an earlier press that is still saving.
                hasApp(current.all, added)
                  ? current
                  : showAll
                    ? { ...current, all: insertAfter(current.all, afterId, [added]) }
                    : // An app added while looking at the favorites becomes one, or it would not show up.
                      { all: [...current.all, added], favorites: insertAfter(current.favorites, afterId, [added]) },
              );
            }}
          />
        }
      />
      <Action
        title="Add New Apps from Dock"
        icon={Icon.Download}
        shortcut={shortcuts.addFromDock}
        onAction={addNewFromDock}
      />
      <Action title="Change Shortcuts…" icon={Icon.Keyboard} onAction={openExtensionPreferences} />
      <Action
        title="Reset to Dock"
        icon={Icon.ArrowCounterClockwise}
        style={Action.Style.Destructive}
        onAction={resetToDock}
      />
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading}
      // Raycast still does the matching; the text is only watched to know when a search is on.
      filtering={true}
      onSearchTextChange={setSearchText}
      selectedItemId={selectedId}
      searchBarPlaceholder={
        moving ? `Choose where to drop ${moving.name}…` : showAll ? "Search all apps…" : "Search favorites…"
      }
      searchBarAccessory={
        isLoading ? undefined : (
          <List.Dropdown
            tooltip="Which apps to show"
            value={showAll ? "all" : "favorites"}
            onChange={(value) => changeShowAll(value === "all")}
          >
            {/* The shortcut is named where the switch is: as the heading of the open dropdown. */}
            <List.Dropdown.Section title={modeKeys ? `Switch with ${modeKeys}` : undefined}>
              <List.Dropdown.Item title="Favorites" value="favorites" icon={Icon.Star} />
              <List.Dropdown.Item title="All Apps" value="all" icon={Icon.AppWindowGrid3x3} />
            </List.Dropdown.Section>
          </List.Dropdown>
        )
      }
    >
      {error && items.length === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not read the Dock"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={reload} />
              {listActions()}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={noFavorites ? Icon.Star : Icon.AppWindowGrid3x3}
          title={noFavorites ? "No favorites yet" : "No apps here"}
          description={
            noFavorites
              ? `Switch to all apps${modeKeys && ` (${modeKeys})`}, then add an app to your favorites${favoriteKeys && ` (${favoriteKeys})`}.`
              : "Add an application or reset the list to your Dock."
          }
          actions={<ActionPanel>{listActions()}</ActionPanel>}
        />
      )}
      {sections.map((section) => (
        <List.Section
          key={section.key}
          // A named group reads as a heading, with the number of its apps next to it.
          title={section.separator ? (section.separator.title ?? UNNAMED_SEPARATOR) : undefined}
          subtitle={section.separator?.title ? String(section.apps.length) : undefined}
        >
          {section.apps.map((app) => {
            // Search results are not a place in either list, so there is nothing to arrange them against.
            const index = searching ? -1 : shown.indexOf(app);
            const previous: DockItem | undefined = searching ? undefined : shown[index - 1];
            const next: DockItem | undefined = searching ? undefined : shown[index + 1];
            const isFavorite = favoriteIds.has(app.id);
            const path = locate(app);
            // Until the installed apps are known, a moved app is not called missing.
            const missing = !path && !isLoadingInstalled;
            const appIsRunning = isRunning(running, app);
            const accessories: List.Item.Accessory[] = [];
            if (moving?.id === app.id) accessories.push({ tag: { value: "Moving", color: Color.Blue } });
            if (missing) accessories.push({ tag: { value: "Not Found", color: Color.Orange } });
            if (appIsRunning) {
              accessories.push({ icon: { source: Icon.Dot, tintColor: Color.SecondaryText }, tooltip: "Running" });
            }

            return (
              <List.Item
                key={app.id}
                id={app.id}
                title={app.name}
                // The favorite star sits next to the name; on the right it would crowd the running dot.
                subtitle={isFavorite && (showAll || searching) ? "★" : undefined}
                icon={
                  missing
                    ? { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText }
                    : { fileIcon: path ?? app.path }
                }
                keywords={app.bundleId ? [app.bundleId] : undefined}
                accessories={accessories}
                actions={
                  moving ? (
                    <ActionPanel title={`Moving ${moving.name}`}>
                      {moving.id !== app.id &&
                        // Like a drag: dropping on an app further down lands below it, further up lands above it.
                        (index > movingIndex ? (["below", "above"] as const) : (["above", "below"] as const)).map(
                          (where) => (
                            <Action
                              key={where}
                              title={where === "above" ? `Drop Above ${app.name}` : `Drop Below ${app.name}`}
                              icon={where === "above" ? Icon.ArrowUp : Icon.ArrowDown}
                              onAction={() => drop(app, where)}
                            />
                          ),
                        )}
                      <Action
                        title="Cancel Move"
                        icon={Icon.XMarkCircle}
                        shortcut={shortcuts.pickUp}
                        onAction={() => {
                          setMovingId(undefined);
                          setSelectedId(moving.id);
                        }}
                      />
                    </ActionPanel>
                  ) : (
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action title="Open" icon={Icon.AppWindow} onAction={() => launch(app, path)} />
                        {path && <Action.ShowInFinder path={path} />}
                        {appIsRunning && app.bundleId !== FINDER_BUNDLE_ID && (
                          <Action
                            title="Quit Application"
                            icon={Icon.Power}
                            // ⌘Q is reserved by Raycast (it would be ignored), so the default is ⌃Q.
                            shortcut={shortcuts.quit}
                            onAction={() => quit(app, refresh)}
                          />
                        )}
                      </ActionPanel.Section>

                      <ActionPanel.Section title="Arrange">
                        {!searching && shown.some((item) => item.type === "app" && item.id !== app.id) && (
                          <Action
                            title="Pick up to Move…"
                            icon={Icon.DragHandle}
                            shortcut={shortcuts.pickUp}
                            onAction={() => {
                              setSelectedId(app.id);
                              setMovingId(app.id);
                            }}
                          />
                        )}
                        {previous && (
                          <Action
                            title="Move up"
                            icon={Icon.ArrowUp}
                            shortcut={shortcuts.moveUp}
                            onAction={() => update((current) => moveBy(current, app.id, -1))}
                          />
                        )}
                        {next && (
                          <Action
                            title="Move Down"
                            icon={Icon.ArrowDown}
                            shortcut={shortcuts.moveDown}
                            onAction={() => update((current) => moveBy(current, app.id, 1))}
                          />
                        )}
                        <Action
                          title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                          icon={isFavorite ? Icon.StarDisabled : Icon.Star}
                          shortcut={shortcuts.toggleFavorite}
                          onAction={() =>
                            // A new favorite goes to the end of the favorites; its place there is its own.
                            updateLists((current) => ({
                              ...current,
                              // Decided on the latest lists, not on the row as drawn: an earlier press may
                              // still be saving.
                              favorites: current.favorites.some((item) => item.id === app.id)
                                ? remove(current.favorites, app.id)
                                : [...current.favorites, app],
                            }))
                          }
                        />
                        <Action
                          title="Remove from List"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          shortcut={shortcuts.remove}
                          onAction={() =>
                            removeWithUndo(`Removed ${app.name}`, (current) => ({
                              all: remove(current.all, app.id),
                              favorites: remove(current.favorites, app.id),
                            }))
                          }
                        />
                      </ActionPanel.Section>

                      <ActionPanel.Section title="Separators">
                        {next?.type === "app" && (
                          <Action
                            title="Add Separator Below"
                            icon={Icon.Minus}
                            shortcut={shortcuts.separatorBelow}
                            onAction={() => update((current) => insertSeparator(current, app.id, "below"))}
                          />
                        )}
                        {previous?.type === "app" && (
                          <Action
                            title="Add Separator Above"
                            icon={Icon.Minus}
                            shortcut={shortcuts.separatorAbove}
                            onAction={() => update((current) => insertSeparator(current, app.id, "above"))}
                          />
                        )}
                        {section.separator && (
                          <Action.Push
                            title={section.separator.title ? "Rename Group…" : "Name Group…"}
                            icon={Icon.Pencil}
                            shortcut={shortcuts.renameGroup}
                            target={
                              <RenameGroup
                                separator={section.separator}
                                onRename={(title) =>
                                  update((current) => renameSeparator(current, section.separator!.id, title))
                                }
                              />
                            }
                          />
                        )}
                        {section.separator && (
                          <Action
                            title="Remove Separator Above Group"
                            icon={Icon.XMarkCircle}
                            style={Action.Style.Destructive}
                            shortcut={shortcuts.removeSeparator}
                            onAction={() =>
                              removeWithUndo(
                                section.separator!.title
                                  ? `Removed group "${section.separator!.title}"`
                                  : "Removed separator",
                                onShown((current) => remove(current, section.separator!.id)),
                              )
                            }
                          />
                        )}
                      </ActionPanel.Section>

                      {listActions(app.id)}
                    </ActionPanel>
                  )
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}

function RenameGroup(props: { separator: SeparatorItem; onRename: (title: string) => Promise<boolean> }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Group Name"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            onSubmit={async (values: { title: string }) => {
              // The form stays open when the name could not be saved.
              if (await props.onRename(values.title)) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Name"
        placeholder="Leave empty for a plain separator"
        defaultValue={props.separator.title ?? ""}
      />
    </Form>
  );
}

function AddApplication(props: { items: DockItem[]; onAdd: (app: Application) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const { data, error, isLoading, revalidate } = usePromise(getApplications, [], {
    failureToastOptions: { title: "Could not load installed apps" },
  });
  const apps = useMemo(
    () => (data ?? []).filter((app) => !hasApp(props.items, app)).sort((a, b) => a.name.localeCompare(b.name)),
    [data, props.items],
  );

  return (
    <List isLoading={isLoading} navigationTitle="Add Application" searchBarPlaceholder="Search installed apps…">
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load installed apps"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.AppWindowGrid3x3}
          title="No apps to add"
          description="Every installed app is already in the list."
        />
      )}
      {apps.map((app) => (
        <List.Item
          key={app.path}
          title={app.name}
          icon={{ fileIcon: app.path }}
          actions={
            <ActionPanel>
              <Action
                title="Add to List"
                icon={Icon.Plus}
                onAction={async () => {
                  // The picker stays open when the app could not be saved.
                  if (await props.onAdd(app)) pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
