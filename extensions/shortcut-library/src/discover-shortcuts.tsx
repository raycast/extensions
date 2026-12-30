import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  confirmAlert,
  getPreferenceValues,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { runAppleScript, showFailureToast, usePromise } from "@raycast/utils";
import { platform } from "os";
import { useRef, useState } from "react";
import { getActiveApplication } from "./active-app";
import { isShortcutForApp } from "./apps";
import { generateId, isDuplicate, loadShortcuts, saveShortcuts } from "./data";
import { applyDiscovery, isSameDiscoverItem } from "./discover";
import { normalizeKeyPart } from "./schema";
import type { Shortcut } from "./types";
import { keyAccessories } from "./key-display";
import type { KeycapColor, KeyDisplayMode } from "./key-display";
import { discoverMenuShortcuts } from "./scanner";
import { READ_MENU_SHORTCUTS_SCRIPT } from "./scripts/read-menu-shortcuts";

interface MenuItem {
  title: string;
  titles: string[];
  indices: number[];
  pid: number;
  keys: string;
}

type Source = "menu" | "overrides";

const menuPath = (item: MenuItem) => item.titles.slice(0, -1).join(" → ");

export default function Command({ onChanged, navigationTitle }: { onChanged?: () => void; navigationTitle?: string }) {
  const { pop } = useNavigation();
  const [source, setSource] = useState<Source>("menu");
  const [searchText, setSearchText] = useState("");
  const running = useRef(false);
  const mutating = useRef(false);
  const abortable = useRef<AbortController | null>(null);
  const isMac = platform() === "darwin";
  const preferences = getPreferenceValues<Preferences.DiscoverShortcuts>();
  const keyDisplay: KeyDisplayMode = preferences.keyDisplay;
  const keycapColor: KeycapColor = preferences.keycapColor;

  const {
    data: menuState,
    error: menuError,
    isLoading: menuLoading,
    revalidate: revalidateMenu,
  } = usePromise(
    async () => {
      const app = await getActiveApplication();
      if (!app?.bundleId) throw new Error("Focus an application, then reopen this command.");
      const stdout = await runMenuItemScript(app.bundleId, undefined, abortable.current?.signal);
      const result: { items: MenuItem[] } | { error: string } = JSON.parse(stdout);
      if ("error" in result) throw new Error(result.error);
      return { app, items: result.items };
    },
    [],
    { execute: isMac, abortable }
  );

  const {
    data: scan,
    error: scanError,
    isLoading: scanLoading,
    revalidate: revalidateScan,
  } = usePromise(
    async () => {
      const [result, existing] = await Promise.all([discoverMenuShortcuts(), loadShortcuts()]);
      return { apps: result.apps, failedApps: result.failedApps, readFiles: result.readFiles, existing };
    },
    [],
    { execute: isMac && source === "overrides" }
  );

  if (!isMac) {
    return (
      <List navigationTitle={navigationTitle}>
        <List.EmptyView
          title="Discover is macOS-only"
          description="App menu shortcut scanning relies on macOS preferences. Use Import from JSON to bring shortcuts in here."
        />
      </List>
    );
  }

  const incoming = scan?.apps.flatMap((a) => a.shortcuts) ?? [];
  const pendingDiscovery = scan ? applyDiscovery(scan.existing, incoming, true, scan.readFiles) : undefined;
  const hasPendingDiscovery = Boolean(
    pendingDiscovery && (pendingDiscovery.added.length > 0 || pendingDiscovery.removed.length > 0)
  );
  const replaces = (s: Shortcut) =>
    Boolean(
      scan?.existing.some(
        (e) => e.source === "discover" && isSameDiscoverItem(e, s) && normalizeKeyDifference(e.keys, s.keys)
      )
    );

  async function runMenuAction(item: MenuItem) {
    if (!menuState?.app.bundleId || running.current) return;
    running.current = true;
    try {
      await closeMainWindow();
      const stdout = await runMenuItemScript(menuState.app.bundleId, item);
      const result = JSON.parse(stdout);
      if (result.error) throw new Error(result.error);
    } catch (e) {
      await showFailureToast(e, { title: "Could not run menu item" });
    } finally {
      running.current = false;
    }
  }

  async function addMenuShortcut(item: MenuItem) {
    if (!menuState || mutating.current) return;
    mutating.current = true;
    try {
      const saved = await loadShortcuts();
      const path = menuPath(item);
      const shortcut: Shortcut = {
        id: generateId(),
        category: menuState.app.name,
        app: menuState.app.name,
        appBundleId: menuState.app.bundleId,
        title: item.title,
        keys: item.keys,
        tags: path ? [path] : undefined,
      };
      const sameApp = saved.filter((s) => isShortcutForApp(s, menuState.app));
      const exists = isDuplicate(shortcut, sameApp);
      if (!exists) await saveShortcuts([...saved, shortcut]);
      onChanged?.();
      await showToast({
        style: Toast.Style.Success,
        title: exists ? "Already in Shortcut Library" : "Added to Shortcut Library",
        message: `${menuState.app.name} · ${item.title}`,
      });
    } catch (e) {
      await showFailureToast(e, { title: "Could not add shortcut" });
    } finally {
      mutating.current = false;
    }
  }

  async function commit(outcome: ReturnType<typeof applyDiscovery>) {
    if (outcome.added.length === 0 && outcome.removed.length === 0) {
      await showFailureToast(new Error("Nothing to import"), { title: "Nothing to import" });
      return;
    }
    await saveShortcuts(outcome.next);
    onChanged?.();
    const imported = outcome.added.length > 0;
    showToast({
      style: Toast.Style.Success,
      title: imported
        ? `Imported ${outcome.added.length} shortcut${outcome.added.length === 1 ? "" : "s"}`
        : `Removed ${outcome.removed.length} outdated shortcut${outcome.removed.length === 1 ? "" : "s"}`,
      message: imported && outcome.removed.length > 0 ? `${outcome.removed.length} outdated removed` : undefined,
    });
    pop();
  }

  async function importShortcut(item: Shortcut) {
    if (mutating.current) return;
    mutating.current = true;
    try {
      const existing = await loadShortcuts();
      await commit(applyDiscovery(existing, [item], false));
    } catch (e) {
      await showFailureToast(e, { title: "Could not save shortcuts" });
    } finally {
      mutating.current = false;
    }
  }

  async function importAll() {
    if (!scan || mutating.current) return;
    mutating.current = true;
    try {
      const existing = await loadShortcuts();
      const outcome = applyDiscovery(existing, incoming, true, scan.readFiles);
      const removesOnly = outcome.added.length === 0 && outcome.removed.length > 0;
      const removesAnything = outcome.removed.length > 0;
      const unreadableNote =
        scan.failedApps.length > 0
          ? `\n\n${scan.failedApps.length} preference file(s) unreadable — shortcuts imported from them won't be touched.`
          : "";
      const confirmed = await confirmAlert({
        title: removesOnly ? "Remove outdated shortcuts?" : "Import discovered shortcuts?",
        message: removesOnly
          ? `${outcome.removed.length} outdated shortcut${outcome.removed.length === 1 ? "" : "s"} will be removed from Shortcut Library.${unreadableNote}`
          : `${outcome.added.length} to add, ${outcome.removed.length} outdated to remove.${unreadableNote}`,
        primaryAction: {
          title: removesOnly ? "Remove" : removesAnything ? "Import & Remove" : "Import",
          style: removesAnything ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
        },
      });
      if (!confirmed) return;
      await commit(outcome);
    } catch (e) {
      await showFailureToast(e, { title: "Could not save shortcuts" });
    } finally {
      mutating.current = false;
    }
  }

  const sourceDropdown = (
    <List.Dropdown tooltip="Choose discovery source" value={source} onChange={(value) => setSource(value as Source)}>
      <List.Dropdown.Item
        value="menu"
        title={menuState?.app.name ? `Active App Menu (${menuState.app.name})` : "Active App Menu"}
      />
      <List.Dropdown.Item value="overrides" title={`System Overrides${scan ? ` (${incoming.length})` : ""}`} />
    </List.Dropdown>
  );

  return (
    <List
      navigationTitle={navigationTitle}
      searchBarPlaceholder={
        source === "menu" ? "Search menu actions, paths, or keys…" : "Filter discovered shortcuts..."
      }
      searchBarAccessory={sourceDropdown}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
      isLoading={source === "menu" ? menuLoading : scanLoading}
    >
      {source === "menu" ? (
        menuError ? (
          <List.EmptyView
            title="Cannot Read Menu"
            description={menuError.message}
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidateMenu} />
              </ActionPanel>
            }
          />
        ) : !menuState ? (
          <List.EmptyView title="Reading Active App Menu…" />
        ) : menuState.items.length === 0 ? (
          <List.EmptyView
            title="No Menu Shortcuts Found"
            description="This app did not expose recognizable keyboard shortcuts in its current menu."
          />
        ) : (
          menuState.items.map((item, index) => (
            <List.Item
              key={`${item.indices.join(".")}-${index}`}
              title={item.title}
              subtitle={menuPath(item) || undefined}
              keywords={[item.keys, item.title, ...item.titles]}
              accessories={keyAccessories(item.keys, keyDisplay, keycapColor)}
              actions={
                <ActionPanel>
                  <Action title="Run Menu Item" icon={Icon.Play} onAction={() => runMenuAction(item)} />
                  <Action title="Add to Shortcut Library" icon={Icon.Plus} onAction={() => addMenuShortcut(item)} />
                </ActionPanel>
              }
            />
          ))
        )
      ) : scanError ? (
        <List.EmptyView
          title="Scan failed"
          description={scanError.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidateScan} />
            </ActionPanel>
          }
        />
      ) : !scan || scanLoading ? (
        <List.EmptyView
          title="Scanning apps…"
          description="Apps whose menus you customized in System Settings appear here"
        />
      ) : (
        <>
          {scan.apps.map((app) => (
            <List.Section
              key={app.shortcuts[0]?.sourceFile ?? app.app}
              title={app.app}
              subtitle={`${app.shortcuts.length}`}
            >
              {app.shortcuts.map((s) => (
                <List.Item
                  key={s.id}
                  title={s.title}
                  subtitle={replaces(s) ? "replaces imported copy" : undefined}
                  keywords={[s.keys]}
                  accessories={keyAccessories(s.keys, keyDisplay, keycapColor)}
                  actions={
                    <ActionPanel>
                      <Action title="Import All" icon={Icon.Download} onAction={importAll} />
                      <Action title={`Import "${s.title}"`} icon={Icon.Download} onAction={() => importShortcut(s)} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ))}
          {incoming.length === 0 && !hasPendingDiscovery && (
            <List.EmptyView title="No menu shortcut customizations found" description="Nothing to import right now" />
          )}
          {(incoming.length > 0 || hasPendingDiscovery) && (
            <List.Item
              title={
                incoming.length > 0
                  ? `Import All (${incoming.length})`
                  : `Remove ${pendingDiscovery?.removed.length ?? 0} Outdated Shortcuts`
              }
              actions={
                <ActionPanel>
                  <Action
                    title={incoming.length > 0 ? "Import All" : "Remove Outdated Shortcuts"}
                    icon={incoming.length > 0 ? Icon.Download : Icon.Trash}
                    style={incoming.length > 0 ? Action.Style.Regular : Action.Style.Destructive}
                    onAction={() => importAll()}
                  />
                </ActionPanel>
              }
            />
          )}
        </>
      )}
    </List>
  );
}

async function runMenuItemScript(bundleId: string, item?: MenuItem, signal?: AbortSignal): Promise<string> {
  const args = item ? [bundleId, JSON.stringify(item)] : [bundleId];
  return runAppleScript(READ_MENU_SHORTCUTS_SCRIPT, args, {
    language: "JavaScript",
    timeout: 20000,
    signal,
  });
}

function normalizeKeyDifference(a: string, b: string): boolean {
  return normalizeKeyPart(a) !== normalizeKeyPart(b);
}
