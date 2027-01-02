import { ReactElement } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  Icon,
  Keyboard,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import {
  closeDuplicateTabs,
  closeTab,
  focusWindow,
  launchWorkspace,
  muteAllPlayingTabs,
  openInPrivateWindow,
  openNewTab,
  setActiveTab,
  toggleMuteTab,
} from "../actions";
import { DEFAULT_PROFILE_ID } from "../constants";
import { SettingsProfileOpenBehaviour, Tab, Workspace } from "../types/interfaces";
import { getCurrentProfileCacheKey } from "../utils/appUtils";

const SHORTCUT_COPY_MARKDOWN: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "m" },
  Windows: { modifiers: ["ctrl", "shift"], key: "m" },
};

const SHORTCUT_INPRIVATE: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "n" },
  Windows: { modifiers: ["ctrl", "shift"], key: "n" },
};

const SHORTCUT_MUTE: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "m" },
  Windows: { modifiers: ["ctrl"], key: "m" },
};

const SHORTCUT_CLOSE_TAB: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "w" },
  Windows: { modifiers: ["ctrl"], key: "w" },
};

export class EdgeActions {
  public static NewTab = NewTabActions;
  public static TabList = TabListItemActions;
  public static TabHistory = HistoryItemActions;
  public static Workspace = WorkspaceItemActions;
}

function formatMarkdownLink(title: string, url: string): string {
  const safeTitle = (title || url).replace(/\[/g, "\\[").replace(/\]/g, "\\]");
  return `[${safeTitle}](${url})`;
}

function resolveOpenBehaviour(raw?: string): SettingsProfileOpenBehaviour {
  if (raw === SettingsProfileOpenBehaviour.ProfileCurrent) return SettingsProfileOpenBehaviour.ProfileCurrent;
  if (raw === SettingsProfileOpenBehaviour.ProfileOriginal) return SettingsProfileOpenBehaviour.ProfileOriginal;
  return SettingsProfileOpenBehaviour.Default;
}

function NewTabActions({ query }: { query?: string }): ReactElement {
  const { openTabInProfile } = getPreferenceValues<Preferences>();
  const [profileCurrent] = useCachedState(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);

  return (
    <ActionPanel title="New Tab">
      <Action
        icon={Icon.Plus}
        onAction={async () => {
          try {
            await openNewTab({
              query,
              profileCurrent,
              openTabInProfile: resolveOpenBehaviour(openTabInProfile),
            });
          } catch (err) {
            await showFailureToast(err, { title: "Couldn't open tab" });
          }
        }}
        title={query ? `Search "${query}"` : "Open Empty Tab"}
      />
      <Action
        icon={Icon.EyeDisabled}
        title={query ? `Search "${query}" in InPrivate` : "Open InPrivate Window"}
        shortcut={SHORTCUT_INPRIVATE}
        onAction={async () => {
          try {
            await openInPrivateWindow({ query });
          } catch (err) {
            await showFailureToast(err, { title: "Couldn't open InPrivate window" });
          }
        }}
      />
    </ActionPanel>
  );
}

function TabListItemActions({ tab, allTabs, onRefresh }: { tab: Tab; allTabs?: Tab[]; onRefresh?: () => void }) {
  const tabsForCopy = allTabs && allTabs.length > 0 ? allTabs : [tab];
  const anyPlaying = tabsForCopy.some((t) => t.audio === "playing");

  async function handleCloseTab() {
    try {
      await closeTab(tab);
      onRefresh?.();
      await showToast({
        style: Toast.Style.Success,
        title: "Closed tab",
        message: tab.title,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Couldn't close tab" });
    }
  }

  async function handleToggleMute() {
    try {
      const res = await toggleMuteTab(tab);
      onRefresh?.();
      await showToast({
        style: Toast.Style.Success,
        title: res.muted ? "Muted tab" : "Unmuted tab",
        message: tab.title,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Couldn't toggle audio" });
    }
  }

  async function handleMuteAll() {
    try {
      const res = await muteAllPlayingTabs();
      onRefresh?.();
      const suffix =
        res.uncheckedMinimizedWindows > 0
          ? ` (${res.uncheckedMinimizedWindows} minimized ${res.uncheckedMinimizedWindows === 1 ? "window" : "windows"} couldn't be checked)`
          : "";
      await showToast({
        style: Toast.Style.Success,
        title:
          res.mutedCount > 0
            ? `Muted ${res.mutedCount} playing ${res.mutedCount === 1 ? "tab" : "tabs"}${suffix}`
            : `No tabs playing audio${suffix}`,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Couldn't mute tabs" });
    }
  }

  async function handleCloseDuplicates() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking for duplicate tabs..." });
    try {
      const res = await closeDuplicateTabs();
      onRefresh?.();
      const suffix =
        res.uncheckedMinimizedWindows > 0
          ? ` (${res.uncheckedMinimizedWindows} minimized ${res.uncheckedMinimizedWindows === 1 ? "window" : "windows"} skipped)`
          : "";
      toast.style = Toast.Style.Success;
      toast.title =
        res.closedCount > 0
          ? `Closed ${res.closedCount} duplicate ${res.closedCount === 1 ? "tab" : "tabs"}${suffix}`
          : `No duplicate tabs found${suffix}`;
    } catch (err) {
      await toast.hide();
      await showFailureToast(err, { title: "Couldn't close duplicates" });
    }
  }

  async function handleCopyAllMarkdown() {
    const lines = tabsForCopy.map((t) => `- ${t.markdownLink()}`);
    await Clipboard.copy(lines.join("\n"));
    await showHUD(`Copied ${tabsForCopy.length} ${tabsForCopy.length === 1 ? "tab" : "tabs"} as Markdown`);
  }

  async function handleCopyAllUrls() {
    const urls = tabsForCopy.map((t) => t.url).filter(Boolean);
    if (urls.length === 0) {
      await showFailureToast(new Error("None of the open tabs have a readable URL."), {
        title: "No URLs available to copy",
      });
      return;
    }
    const skipped = tabsForCopy.length - urls.length;
    await Clipboard.copy(urls.join("\n"));
    await showHUD(
      skipped > 0
        ? `Copied ${urls.length} ${urls.length === 1 ? "URL" : "URLs"} (${skipped} skipped)`
        : `Copied ${urls.length} ${urls.length === 1 ? "URL" : "URLs"}`,
    );
  }

  return (
    <ActionPanel title={tab.title}>
      {/* Primary and secondary actions are strictly non-mutating */}
      <ActionPanel.Section>
        <GoToTab tab={tab} />
        {tab.url ? (
          <Action.CopyToClipboard title="Copy URL" content={tab.url} shortcut={Keyboard.Shortcut.Common.Copy} />
        ) : onRefresh ? (
          <Action
            title="Refresh Tabs"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        ) : null}
        {tab.url ? (
          <Action.CopyToClipboard
            title="Copy as Markdown"
            content={tab.markdownLink()}
            shortcut={SHORTCUT_COPY_MARKDOWN}
          />
        ) : null}
        {tab.url ? (
          <Action
            title="Open in InPrivate Window"
            icon={Icon.EyeDisabled}
            shortcut={SHORTCUT_INPRIVATE}
            onAction={async () => {
              try {
                await openInPrivateWindow({ url: tab.url });
              } catch (err) {
                await showFailureToast(err, { title: "Couldn't open InPrivate window" });
              }
            }}
          />
        ) : null}
        {tab.minimized ? (
          <Action
            title="Restore Window"
            icon={Icon.AppWindow}
            onAction={async () => {
              await closeMainWindow();
              try {
                await focusWindow(tab.hwnd);
              } catch (err) {
                await showFailureToast(err, { title: "Couldn't restore window" });
              }
            }}
          />
        ) : null}
      </ActionPanel.Section>

      <ActionPanel.Section title="Tab Controls">
        {tab.audio !== "none" ? (
          <Action
            title={tab.audio === "muted" ? "Unmute Tab" : "Mute Tab"}
            icon={tab.audio === "muted" ? Icon.SpeakerOn : Icon.SpeakerOff}
            shortcut={SHORTCUT_MUTE}
            onAction={handleToggleMute}
          />
        ) : null}
        <Action
          title="Close Tab"
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          shortcut={SHORTCUT_CLOSE_TAB}
          onAction={handleCloseTab}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="All Tabs">
        <Action title="Copy All Open Tabs as Markdown" icon={Icon.Document} onAction={handleCopyAllMarkdown} />
        <Action title="Copy All Open Tab URLs" icon={Icon.Link} onAction={handleCopyAllUrls} />
        {anyPlaying ? <Action title="Mute All Playing Tabs" icon={Icon.SpeakerOff} onAction={handleMuteAll} /> : null}
        <Action
          title="Close Duplicate Tabs"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={handleCloseDuplicates}
        />
        {tab.url && onRefresh ? (
          <Action
            title="Refresh Tabs"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        ) : null}
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function HistoryItemActions({
  title,
  url,
  profile: profileOriginal,
}: {
  title: string;
  url: string;
  profile: string;
}): ReactElement {
  const { openTabInProfile } = getPreferenceValues<Preferences>();
  const [profileCurrent] = useCachedState(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);

  async function openWith(behaviour: SettingsProfileOpenBehaviour) {
    try {
      await openNewTab({ url, profileOriginal, profileCurrent, openTabInProfile: behaviour });
    } catch (err) {
      await showFailureToast(err, { title: "Couldn't open URL in Edge" });
    }
  }

  return (
    <ActionPanel title={title}>
      <Action icon={Icon.Globe} onAction={() => openWith(resolveOpenBehaviour(openTabInProfile))} title="Open" />
      <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
      <Action.CopyToClipboard
        title="Copy as Markdown"
        content={formatMarkdownLink(title, url)}
        shortcut={SHORTCUT_COPY_MARKDOWN}
      />
      <Action
        icon={Icon.EyeDisabled}
        title="Open in InPrivate Window"
        shortcut={SHORTCUT_INPRIVATE}
        onAction={async () => {
          try {
            await openInPrivateWindow({ url });
          } catch (err) {
            await showFailureToast(err, { title: "Couldn't open InPrivate window" });
          }
        }}
      />
      <ActionPanel.Section title="Open in Profile">
        <Action
          icon={Icon.Person}
          onAction={() => openWith(SettingsProfileOpenBehaviour.ProfileCurrent)}
          title="Open in Current Profile"
        />
        <Action
          icon={Icon.Person}
          onAction={() => openWith(SettingsProfileOpenBehaviour.ProfileOriginal)}
          title="Open in Original Profile"
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function WorkspaceItemActions({ workspace, profile }: { workspace: Workspace; profile: string }) {
  const handleLaunchWorkspace = async () => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Launching workspace...",
    });

    try {
      await launchWorkspace(profile, workspace.id);
      toast.style = Toast.Style.Success;
      toast.title = "Workspace launched";
      await closeMainWindow();
    } catch (err) {
      await toast.hide();
      await showFailureToast(err, { title: "Failed to launch workspace" });
    }
  };

  return (
    <ActionPanel>
      <Action icon={Icon.Compass} title="Open" onAction={handleLaunchWorkspace} />
      {workspace.connectionUrl ? (
        <Action.CopyToClipboard
          content={workspace.connectionUrl}
          title="Copy Share Link"
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      ) : null}
    </ActionPanel>
  );
}

function GoToTab(props: { tab: Tab }) {
  async function handleAction() {
    await closeMainWindow();
    try {
      await setActiveTab(props.tab);
    } catch (err) {
      await showFailureToast(err, { title: "Couldn't switch tab" });
    }
  }

  return (
    <Action
      title={props.tab.minimized ? "Restore Window & Open Tab" : "Open Tab"}
      icon={{ source: props.tab.minimized ? Icon.AppWindow : Icon.Eye }}
      onAction={handleAction}
    />
  );
}
