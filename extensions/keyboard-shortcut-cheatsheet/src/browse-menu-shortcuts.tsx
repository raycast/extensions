import {
  Action,
  ActionPanel,
  type Application,
  closeMainWindow,
  showHUD,
  environment,
  getFrontmostApplication,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { useEffect, useRef, useState } from "react";

import { generateId, isDuplicate, loadShortcuts, saveShortcuts } from "./data";
import { ShortcutRow } from "./shortcut-row";

interface MenuItem {
  title: string;
  titles: string[];
  indices: number[];
  pid: number;
  keys: string;
}

const runFile = promisify(execFile);
const menuScript = join(environment.assetsPath, "read-menu-shortcuts.js");
const menuPath = (item: MenuItem) => item.titles.slice(0, -1).join(" → ");

export default function Command() {
  return <MenuShortcuts />;
}

export function MenuShortcuts({ activeApp }: { activeApp?: Application }) {
  const [app, setApp] = useState<Application>();
  const [items, setItems] = useState<MenuItem[]>();
  const [error, setError] = useState<string>();
  const saving = useRef(false);

  const running = useRef(false);
  async function runMenuItem(item: MenuItem) {
    if (!app?.bundleId || running.current) return;
    running.current = true;
    try {
      await closeMainWindow();
      const { stdout } = await runFile(
        "/usr/bin/osascript",
        ["-l", "JavaScript", menuScript, app.bundleId, JSON.stringify(item)],
        { timeout: 10000 }
      );
      const result = JSON.parse(stdout);
      if (result.error) throw new Error(result.error);
    } catch (e) {
      await showHUD(e instanceof Error ? e.message : "Could not run menu item.");
    } finally {
      running.current = false;
    }
  }

  async function addToCheatsheet(item: MenuItem) {
    if (!app || saving.current) return;
    saving.current = true;
    try {
      const saved = await loadShortcuts();
      const shortcut = {
        id: generateId(),
        category: app.name,
        title: item.title,
        keys: item.keys,
        tags: menuPath(item) ? [menuPath(item)] : undefined,
      };
      const exists = isDuplicate(
        shortcut,
        saved.filter((s) => s.category?.toLowerCase() === app.name.toLowerCase())
      );
      if (!exists) await saveShortcuts([...saved, shortcut]);
      await showToast({
        style: Toast.Style.Success,
        title: exists ? "Already in Your Cheatsheet" : "Added to Your Cheatsheet",
        message: `${app.name} · ${item.title}`,
      });
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Add Shortcut",
        message: e instanceof Error ? e.message : String(e),
      });
    } finally {
      saving.current = false;
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function readMenu() {
      if (process.platform !== "darwin") throw new Error("This preview requires macOS.");
      const target = activeApp ?? (await getFrontmostApplication());
      if (controller.signal.aborted) return;
      if (!target.bundleId) throw new Error("Focus an application, then reopen this command.");
      setApp(target);
      const { stdout } = await runFile("/usr/bin/osascript", ["-l", "JavaScript", menuScript, target.bundleId], {
        signal: controller.signal,
        timeout: 20000,
        maxBuffer: 4 * 1024 * 1024,
      });
      const result: { items: MenuItem[] } | { error: string } = JSON.parse(stdout);
      if ("error" in result) throw new Error(result.error);
      if (!controller.signal.aborted) setItems(result.items);
    }
    readMenu().catch((e: Error) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [activeApp]);

  return (
    <List
      navigationTitle={app ? `${app.name} Menu Shortcuts` : "Menu Shortcuts"}
      isLoading={!items && !error}
      searchBarPlaceholder="Search menu actions, paths, or keys…"
    >
      <List.EmptyView
        title={
          error
            ? "Cannot Read Menu"
            : !items
              ? "Reading Menu…"
              : items.length
                ? "No Matching Shortcuts"
                : "No Menu Shortcuts Found"
        }
        description={
          error ??
          (items?.length === 0
            ? "This app did not expose recognizable keyboard shortcuts in its current menu."
            : undefined)
        }
      />
      {items?.map((item, index) => (
        <ShortcutRow
          key={index}
          icon={app ? { fileIcon: app.path } : undefined}
          shortcut={{ title: item.title, keys: item.keys, tags: [menuPath(item)] }}
          actions={
            <ActionPanel>
              <Action title="Run Menu Item" icon={Icon.Play} onAction={() => runMenuItem(item)} />
              <Action title="Add to My Cheatsheet" icon={Icon.Plus} onAction={() => addToCheatsheet(item)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
