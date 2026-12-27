import {
  Action,
  ActionPanel,
  type Application,
  closeMainWindow,
  confirmAlert,
  environment,
  getPreferenceValues,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { useEffect, useRef, useState } from "react";
import { platform } from "os";
import { discoverMenuShortcuts } from "./scanner";
import type { DiscoveredApp } from "./scanner";
import { applyDiscovery, isSameDiscoverItem } from "./discover";
import type { Shortcut } from "./types";
import { getActiveApplication } from "./active-app";
import { isShortcutForApp } from "./apps";
import { generateId, isDuplicate, loadShortcuts, saveShortcuts } from "./data";
import { normalizeKeyPart } from "./schema";
import { keyAccessories } from "./key-display";
import type { KeycapColor, KeyDisplayMode } from "./key-display";

interface ScanState {
  apps: DiscoveredApp[];
  failedApps: string[];
  readFiles: string[];
  existing: Shortcut[];
}

interface MenuItem {
  title: string;
  titles: string[];
  indices: number[];
  pid: number;
  keys: string;
}

interface MenuState {
  app: Application;
  items: MenuItem[];
}

type Source = "menu" | "overrides";

const runFile = promisify(execFile);
const menuScript = join(environment.assetsPath, "read-menu-shortcuts.js");
const menuPath = (item: MenuItem) => item.titles.slice(0, -1).join(" → ");

export default function Command({ onChanged }: { onChanged?: () => void }) {
  const { pop } = useNavigation();
  const [source, setSource] = useState<Source>("menu");
  const [searchText, setSearchText] = useState("");
  const [state, setState] = useState<ScanState>();
  const [error, setError] = useState<string>();
  const [menuState, setMenuState] = useState<MenuState>();
  const [menuError, setMenuError] = useState<string>();
  const running = useRef(false);
  const saving = useRef(false);
  const isMac = platform() === "darwin";
  const preferences = getPreferenceValues<{ keyDisplay?: KeyDisplayMode; keycapColor?: KeycapColor }>();
  const keyDisplay = preferences.keyDisplay ?? "plain";
  const keycapColor = preferences.keycapColor ?? "none";

  useEffect(() => {
    if (!isMac) return;
    let alive = true;
    const controller = new AbortController();

    Promise.all([discoverMenuShortcuts(), loadShortcuts()])
      .then(([result, existing]) => {
        if (alive) {
          setState({ apps: result.apps, failedApps: result.failedApps, readFiles: result.readFiles, existing });
        }
      })
      .catch((e: Error) => {
        if (alive) setError(e.message);
      });

    (async () => {
      try {
        const app = await getActiveApplication();
        if (!app?.bundleId) {
          throw new Error("Focus an application, then reopen this command.");
        }
        const { stdout } = await runFile("/usr/bin/osascript", ["-l", "JavaScript", menuScript, app.bundleId], {
          signal: controller.signal,
          timeout: 20000,
          maxBuffer: 4 * 1024 * 1024,
        });
        const result: { items: MenuItem[] } | { error: string } = JSON.parse(stdout);
        if ("error" in result) throw new Error(result.error);
        if (alive) setMenuState({ app, items: result.items });
      } catch (e) {
        if (alive && !controller.signal.aborted) setMenuError((e as Error).message);
      }
    })();

    return () => {
      alive = false;
      controller.abort();
    };
  }, [isMac]);

  if (!isMac) {
    return (
      <List navigationTitle="Discover Shortcuts">
        <List.EmptyView
          title="Discover is macOS-only"
          description="App menu shortcut scanning relies on macOS preferences. Use Import from JSON to bring shortcuts in here."
        />
      </List>
    );
  }

  const scan = state;
  const incoming = scan?.apps.flatMap((a) => a.shortcuts) ?? [];
  const replaces = (s: Shortcut) =>
    Boolean(
      scan?.existing.some(
        (e) =>
          e.source === "discover" && isSameDiscoverItem(e, s) && normalizeKeyPart(e.keys) !== normalizeKeyPart(s.keys)
      )
    );

  async function runMenuItem(item: MenuItem) {
    if (!menuState?.app.bundleId || running.current) return;
    running.current = true;
    try {
      await closeMainWindow();
      const { stdout } = await runFile(
        "/usr/bin/osascript",
        ["-l", "JavaScript", menuScript, menuState.app.bundleId, JSON.stringify(item)],
        { timeout: 10000 }
      );
      const result = JSON.parse(stdout);
      if (result.error) throw new Error(result.error);
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Could not run menu item", message: (e as Error).message });
    } finally {
      running.current = false;
    }
  }

  async function addMenuShortcut(item: MenuItem) {
    if (!menuState || saving.current) return;
    saving.current = true;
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
      const next = exists ? saved : [...saved, shortcut];
      if (!exists) await saveShortcuts(next);
      setState((prev) => (prev ? { ...prev, existing: next } : prev));
      onChanged?.();
      await showToast({
        style: Toast.Style.Success,
        title: exists ? "Already in Shortcut Library" : "Added to Shortcut Library",
        message: `${menuState.app.name} · ${item.title}`,
      });
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Could not add shortcut", message: (e as Error).message });
    } finally {
      saving.current = false;
    }
  }

  async function commit(outcome: ReturnType<typeof applyDiscovery>) {
    if (outcome.added.length === 0 && outcome.removed.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Nothing to import" });
      return;
    }
    try {
      await saveShortcuts(outcome.next);
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Could not save shortcuts", message: (e as Error).message });
      return;
    }
    setState((prev) => (prev ? { ...prev, existing: outcome.next } : prev));
    onChanged?.();
    showToast({
      style: Toast.Style.Success,
      title: `Imported ${outcome.added.length} shortcut${outcome.added.length === 1 ? "" : "s"}`,
      message: outcome.removed.length > 0 ? `${outcome.removed.length} outdated replaced` : undefined,
    });
    pop();
  }

  async function importAll() {
    if (!scan) return;
    const outcome = applyDiscovery(scan.existing, incoming, true, scan.readFiles);
    const confirmed = await confirmAlert({
      title: "Import discovered shortcuts?",
      message: `${outcome.added.length} to add, ${outcome.removed.length} outdated to remove.${
        scan.failedApps.length > 0
          ? `\n\n${scan.failedApps.length} preference file(s) unreadable — shortcuts imported from them won't be touched.`
          : ""
      }`,
      primaryAction: { title: "Import" },
    });
    if (!confirmed) return;
    await commit(outcome);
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
      navigationTitle="Discover Shortcuts"
      searchBarPlaceholder={
        source === "menu" ? "Search menu actions, paths, or keys…" : "Filter discovered shortcuts..."
      }
      searchBarAccessory={sourceDropdown}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
      isLoading={source === "menu" ? !menuState && !menuError : !state && !error}
    >
      {source === "menu" ? (
        menuError ? (
          <List.EmptyView title="Cannot Read Menu" description={menuError} />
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
                  <Action title="Run Menu Item" onAction={() => runMenuItem(item)} />
                  <Action title="Add to Shortcut Library" onAction={() => addMenuShortcut(item)} />
                </ActionPanel>
              }
            />
          ))
        )
      ) : error ? (
        <List.EmptyView title="Scan failed" description={error} />
      ) : !scan ? (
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
                      <Action
                        title={`Import "${s.title}"`}
                        onAction={() => commit(applyDiscovery(scan.existing, [s], false))}
                      />
                      <Action title="Import All" onAction={importAll} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ))}
          {incoming.length === 0 && (
            <List.EmptyView title="No menu shortcut customizations found" description="Nothing to import right now" />
          )}
          {incoming.length > 0 && (
            <List.Item
              title={`Import All (${incoming.length})`}
              actions={
                <ActionPanel>
                  <Action title="Import All" onAction={() => importAll()} />
                </ActionPanel>
              }
            />
          )}
        </>
      )}
    </List>
  );
}
