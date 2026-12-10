import { Action, ActionPanel, Color, Icon, Keyboard, closeMainWindow, popToRoot } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { openUrlInSearch } from "../lib/browser";
import { closeTabWithFeedback, switchToOpenTab } from "../lib/close-tab-action";
import { SEARCH_BUNDLE_ID } from "../lib/constants";
import { openUrlInPrivateTabWithFeedback, startNewPrivateTabWithFeedback } from "../lib/private-tab-action";
import { SearchTab } from "../lib/types";
import { formatMarkdownLink } from "../lib/utils";

interface BrowserItemActionsProps {
  title: string;
  url: string;
  tab?: SearchTab;
  hasPinnedTabs?: boolean;
  isLoading?: boolean;
  primaryTitle?: string;
  onRefresh?: () => void;
  onTabCloseRefresh?: () => void;
  onTabClosed?: (tabId: string) => void;
  onTabCloseConfirmed?: (tabId: string) => void;
  onTabCloseRollback?: (tabId: string) => void;
  searchFallbackUrl?: string;
  searchFallbackTitle?: string;
}

export function BrowserItemActions({
  title,
  url,
  tab,
  hasPinnedTabs = false,
  isLoading = false,
  primaryTitle = "Open in Search Browser",
  onRefresh,
  onTabCloseRefresh,
  onTabClosed,
  onTabCloseConfirmed,
  onTabCloseRollback,
  searchFallbackUrl,
  searchFallbackTitle,
}: BrowserItemActionsProps) {
  const isLiveTab = tab?.source === "live";

  const handleOpenInSearch = async (targetUrl: string) => {
    try {
      await closeMainWindow();
      await openUrlInSearch(targetUrl);
      await popToRoot();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to open in Search Browser" });
    }
  };

  const handleFocusTab = async () => {
    if (!tab) return;
    await switchToOpenTab(tab, { hasPinnedTabs, skipFastKeyCode: isLoading });
  };

  const handleCloseTab = async () => {
    if (!tab || tab.source !== "live") return;
    await closeTabWithFeedback(tab, {
      hasPinnedTabs,
      isLoading,
      onRefresh: onTabCloseRefresh ?? onRefresh,
      onOptimisticRemove: onTabClosed,
      onCloseConfirmed: onTabCloseConfirmed,
      onRollback: onTabCloseRollback,
    });
  };

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {isLiveTab ? (
          <>
            <Action title="Switch to Tab" icon={Icon.Window} onAction={handleFocusTab} />
            <Action
              title="Open URL in New Tab"
              icon={Icon.Globe}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => handleOpenInSearch(url)}
            />
          </>
        ) : (
          <Action title={primaryTitle} icon={Icon.Globe} onAction={() => handleOpenInSearch(url)} />
        )}
        <Action.OpenInBrowser title="Open in Default Browser" url={url} shortcut={Keyboard.Shortcut.Common.OpenWith} />
        <Action
          title="Open in Private Tab"
          icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={() => openUrlInPrivateTabWithFeedback(url)}
        />
        {searchFallbackUrl && searchFallbackTitle && (
          <Action
            title={searchFallbackTitle}
            icon={Icon.MagnifyingGlass}
            shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
            onAction={() => handleOpenInSearch(searchFallbackUrl)}
          />
        )}
      </ActionPanel.Section>

      <ActionPanel.Section title="Copy">
        <Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard
          title="Copy Title"
          content={title}
          shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
        />
        <Action.CopyToClipboard
          title="Copy as Markdown Link"
          content={formatMarkdownLink(title, url)}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
        />
      </ActionPanel.Section>

      <ActionPanel.Section>
        <Action
          title="New Private Tab"
          icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
          shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
          onAction={startNewPrivateTabWithFeedback}
        />
        <Action.CreateQuicklink
          title="Create Quicklink"
          quicklink={{ name: title, link: url, application: SEARCH_BUNDLE_ID }}
          shortcut={{ modifiers: ["cmd", "shift"], key: "q" }}
        />
        {onRefresh && (
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        )}
      </ActionPanel.Section>

      {isLiveTab && (
        <ActionPanel.Section>
          <Action
            title="Close Tab"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={handleCloseTab}
          />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );
}
