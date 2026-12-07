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
import { useCachedState } from "@raycast/utils";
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
import { Preferences, SettingsProfileOpenBehaviour, Tab, Workspace } from "../types/interfaces";
import { getCurrentProfileCacheKey } from "../utils/appUtils";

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

function NewTabActions({ query }: { query?: string }): ReactElement {
  const { openTabInProfile } = getPreferenceValues<Preferences>();
  const [profileCurrent] = useCachedState(getCurrentProfileCacheKey(), DEFAULT_PROFILE_ID);

  return (
    <ActionPanel title="New Tab">
      <Action
        icon={Icon.Plus}
        onAction={() => openNewTab({ query, profileCurrent, openTabInProfile })}
        title={query ? `Search "${query}"` : "Open Empty Tab"}
      />
      <Action
        icon={Icon.EyeDisabled}
        title={query ? `Search "${query}" in InPrivate` : "Open InPrivate Window"}
        shortcut={{ modifiers: ["ctrl", "shift"], key: "n" }}
        onAction={() => openInPrivateWindow({ query })}
      />
    </ActionPanel>
  );
}

function TabListItemActions({
  tab,
  allTabs,
  onTabClosed,
  onRefresh,
}: {
  tab: Tab;
  allTabs?: Tab[];
  onTabClosed?: (tab: Tab) => void;
  onRefresh?: () => void;
}) {
  const tabsForCopy = allTabs && allTabs.length > 0 ? allTabs : [tab];
  const anyPlaying = tabsForCopy.some((t) => t.audio === "playing");

  async function handleCloseTab() {
    try {
      await closeTab(tab);
      onTabClosed?.(tab);
      await showToast({
        style: Toast.Style.Success,
        title: "Closed tab",
        message: tab.title,
      });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't close tab",
        message: err instanceof Error ? err.message : String(err),
      });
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
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't toggle audio",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleMuteAll() {
    try {
      const res = await muteAllPlayingTabs();
      onRefresh?.();
      await showToast({
        style: Toast.Style.Success,
        title:
          res.mutedCount > 0
            ? `Muted ${res.mutedCount} playing ${res.mutedCount === 1 ? "tab" : "tabs"}`
            : "No tabs playing audio",
      });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't mute tabs",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleCloseDuplicates() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking for duplicate tabs..." });
    try {
      const res = await closeDuplicateTabs();
      onRefresh?.();
      toast.style = Toast.Style.Success;
      toast.title =
        res.closedCount > 0
          ? `Closed ${res.closedCount} duplicate ${res.closedCount === 1 ? "tab" : "tabs"}`
          : "No duplicate tabs found";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't close duplicates";
      toast.message = err instanceof Error ? err.message : String(err);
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
      await showToast({ style: Toast.Style.Failure, title: "No URLs available to copy" });
      return;
    }
    await Clipboard.copy(urls.join("\n"));
    await showHUD(`Copied ${urls.length} ${urls.length === 1 ? "URL" : "URLs"}`);
  }

  return (
    <ActionPanel title={tab.title}>
      <ActionPanel.Section>
        <GoToTab tab={tab} />
        {tab.audio !== "none" ? (
          <Action
            title={tab.audio === "muted" ? "Unmute Tab" : "Mute Tab"}
            icon={tab.audio === "muted" ? Icon.SpeakerOn : Icon.SpeakerOff}
            shortcut={{ modifiers: ["ctrl"], key: "m" }}
            onAction={handleToggleMute}
          />
        ) : null}
        <Action
          title="Close Tab"
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["ctrl"], key: "w" }}
          onAction={handleCloseTab}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="Copy & Open">
        {tab.url ? (
          <Action.CopyToClipboard title="Copy URL" content={tab.url} shortcut={Keyboard.Shortcut.Common.Copy} />
        ) : null}
        {tab.url ? (
          <Action.CopyToClipboard
            title="Copy as Markdown"
            content={tab.markdownLink()}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        ) : null}
        {tab.url ? (
          <Action
            title="Open in InPrivate Window"
            icon={Icon.EyeDisabled}
            shortcut={{ modifiers: ["ctrl", "shift"], key: "n" }}
            onAction={() => openInPrivateWindow({ url: tab.url })}
          />
        ) : null}
        {tab.minimized ? (
          <Action
            title="Restore Window"
            icon={Icon.AppWindow}
            onAction={async () => {
              await closeMainWindow();
              await focusWindow(tab.hwnd);
            }}
          />
        ) : null}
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
        {onRefresh ? (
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

  return (
    <ActionPanel title={title}>
      <Action
        icon={Icon.Globe}
        onAction={() => openNewTab({ url, profileOriginal, profileCurrent, openTabInProfile })}
        title="Open"
      />
      <Action
        icon={Icon.EyeDisabled}
        title="Open in InPrivate Window"
        shortcut={{ modifiers: ["ctrl", "shift"], key: "n" }}
        onAction={() => openInPrivateWindow({ url })}
      />
      <ActionPanel.Section title="Open in Profile">
        <Action
          icon={Icon.Person}
          onAction={() =>
            openNewTab({
              url,
              profileOriginal,
              profileCurrent,
              openTabInProfile: SettingsProfileOpenBehaviour.ProfileCurrent,
            })
          }
          title="Open in Current Profile"
        />
        <Action
          icon={Icon.Person}
          onAction={() =>
            openNewTab({
              url,
              profileOriginal,
              profileCurrent,
              openTabInProfile: SettingsProfileOpenBehaviour.ProfileOriginal,
            })
          }
          title="Open in Original Profile"
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy">
        <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard
          title="Copy as Markdown"
          content={formatMarkdownLink(title, url)}
          shortcut={Keyboard.Shortcut.Common.Copy}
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
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to launch workspace";
      toast.message =
        err instanceof Error ? err.message : "An unknown error occurred while trying to launch the workspace";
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
    // Close Raycast first so Windows lets Microsoft Edge cleanly take foreground focus
    await closeMainWindow();
    try {
      await setActiveTab(props.tab);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't switch tab",
        message: err instanceof Error ? err.message : String(err),
      });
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
