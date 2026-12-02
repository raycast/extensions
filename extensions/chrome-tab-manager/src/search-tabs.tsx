import {
  Action,
  ActionPanel,
  closeMainWindow,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { getFavicon, showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { activateTab, ChromeTab, closeTabs, listTabs } from "./lib/chrome";
import { saveGroup } from "./lib/storage";
import { hostname, matches, plural } from "./lib/text";

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(listTabs, [], {
    failureToastOptions: { title: "Failed to load tabs" },
  });
  const tabs = data?.tabs ?? [];
  const skippedWindowCount = data?.skippedWindowCount ?? 0;
  const [query, setQuery] = useState("");

  // Filter by matching title and url across space-separated query words
  const visible = tabs.filter((tab) => matches(query, tab.title, tab.url));

  async function onSwitch(tab: ChromeTab) {
    try {
      await activateTab(tab.id);
      await closeMainWindow();
      await popToRoot({ clearSearchBar: true });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to switch tab" });
      revalidate();
    }
  }

  async function run(task: () => Promise<string>, failureTitle: string) {
    try {
      await showToast({ style: Toast.Style.Success, title: await task() });
    } catch (error) {
      await showFailureToast(error, { title: failureTitle });
    } finally {
      revalidate();
    }
  }

  // 表示中の一覧はキャッシュで古いことがあるので、保管や閉じる前に読み直す。
  // 読み直した URL を保管するので、表示後に別のページへ移っていても、閉じるページと保管するページがずれない
  async function freshTabs() {
    return (await listTabs()).tabs;
  }

  const onClose = (tab: ChromeTab, save: boolean) =>
    run(async () => {
      const current = (await freshTabs()).find((t) => t.id === tab.id);
      if (!current) throw new Error("Tab not found (it may have been closed)");
      if (save) await saveGroup([current]);
      await closeTabs([current.id]);
      return save ? "Saved and closed tab" : "Closed tab";
    }, "Failed to close tab");

  // 選んだタブのウィンドウを丸ごと保管して閉じる。ウィンドウは新しいタブ 1 枚で残す
  const onSaveWindow = (tab: ChromeTab) =>
    run(async () => {
      const current = await freshTabs();
      const windowId = current.find((t) => t.id === tab.id)?.windowId;
      if (!windowId) throw new Error("Tab not found (it may have been closed)");
      const windowTabs = current.filter((t) => t.windowId === windowId);
      const saved = await saveGroup(windowTabs);
      await closeTabs(
        windowTabs.map((t) => t.id),
        { keepWindowId: windowId },
      );
      return saved > 0 ? `Saved ${plural(saved, "tab")}` : "Nothing to save";
    }, "Failed to save tabs");

  // 選んだタブ以外の、同じウィンドウのタブを保管してから閉じる
  const onCloseOthers = (tab: ChromeTab) =>
    run(async () => {
      const current = await freshTabs();
      const windowId = current.find((t) => t.id === tab.id)?.windowId;
      if (!windowId) throw new Error("Tab not found (it may have been closed)");
      const others = current.filter((t) => t.windowId === windowId && t.id !== tab.id);
      if (others.length === 0) return "No other tabs";
      await saveGroup(others);
      const closed = await closeTabs(others.map((t) => t.id));
      return `Closed ${plural(closed, "tab")} (saved)`;
    }, "Failed to close tabs");

  const retryAction = <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />;
  const skippedTitle = "Some Tabs Could Not Be Loaded";
  const skippedDetail = `${skippedWindowCount} ${skippedWindowCount === 1 ? "window" : "windows"} changed while loading`;

  return (
    <List isLoading={isLoading} filtering={false} onSearchTextChange={setQuery} searchBarPlaceholder="Search tabs...">
      {!isLoading && error && tabs.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Failed to Load Tabs"
          description={error.message || "Please check Raycast automation permissions for Google Chrome."}
          actions={<ActionPanel>{retryAction}</ActionPanel>}
        />
      ) : !isLoading && skippedWindowCount > 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={tabs.length === 0 ? skippedTitle : "No matching tabs"}
          description={tabs.length === 0 ? skippedDetail : `${skippedDetail}. The tab may be in one of them.`}
          actions={<ActionPanel>{retryAction}</ActionPanel>}
        />
      ) : !isLoading ? (
        <List.EmptyView icon={Icon.MagnifyingGlass} title={tabs.length === 0 ? "No open tabs" : "No matching tabs"} />
      ) : null}
      {/* 警告を選択できる行にすると Enter がタブ切り替えではなく Retry になるので、Section の見出しに出す */}
      <List.Section
        title={skippedWindowCount > 0 ? skippedTitle : undefined}
        subtitle={skippedWindowCount > 0 ? `${skippedDetail} · ⌘↵ to retry` : undefined}
      >
        {visible.map((tab) => (
          <List.Item
            key={tab.id}
            title={tab.title || tab.url}
            subtitle={hostname(tab.url)}
            icon={getFavicon(tab.url, { fallback: Icon.Globe })}
            accessories={[{ text: `Window ${tab.windowNumber}` }]}
            actions={
              <ActionPanel>
                <Action title="Switch to Tab" icon={Icon.Switch} onAction={() => onSwitch(tab)} />
                {/* 2 番目のアクションが ⌘↵ になる。見出しの「⌘↵ to retry」と合わせる */}
                {retryAction}
                <Action
                  title="Save and Close Tab"
                  icon={Icon.SaveDocument}
                  shortcut={Keyboard.Shortcut.Common.Save}
                  onAction={() => onClose(tab, true)}
                />
                <Action
                  title="Close Tab"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => onClose(tab, false)}
                />
                <Action
                  title="Save and Close Window"
                  icon={Icon.SaveDocument}
                  shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
                  onAction={() => onSaveWindow(tab)}
                />
                <Action
                  title="Close Other Tabs"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                  onAction={() => onCloseOthers(tab)}
                />
                <Action
                  title="Open Saved Tabs"
                  icon={Icon.Tray}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                  onAction={async () => {
                    try {
                      await launchCommand({ name: "saved-tabs", type: LaunchType.UserInitiated });
                    } catch (error) {
                      await showFailureToast(error, { title: "Failed to open saved tabs" });
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
