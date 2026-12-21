import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  Toast,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showInFinder,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { clearPublicCache } from "../lib/cache";
import { getErrorPresentation } from "../lib/errors";
import { getRevealInFileManagerTitle, modShortcut } from "../lib/format";
import { downloadTorrentFile, mutateBookmark } from "../lib/service";
import type { ExtensionPreferences } from "../lib/types";
import { DEFAULT_SITE_ORIGIN, getForumBase, normalizeSiteOrigin } from "../lib/urls";
import { CookieManagerForm } from "./CookieManagerForm";

export function getSafeForumUrl(): string {
  try {
    const prefs = getPreferenceValues<ExtensionPreferences>();
    return `${getForumBase(normalizeSiteOrigin(prefs.siteOrigin))}/index.php`;
  } catch {
    return `${getForumBase(DEFAULT_SITE_ORIGIN)}/index.php`;
  }
}

export async function handleDownloadTorrentAction(topicId: number): Promise<void> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Downloading Torrent File",
    message: `Topic #${topicId}...`,
  });

  try {
    const prefs = getPreferenceValues<ExtensionPreferences>();
    const result = await downloadTorrentFile(prefs, topicId);
    toast.style = Toast.Style.Success;
    toast.title = "Torrent Downloaded";
    toast.message = result.filename;
    toast.primaryAction = {
      title: getRevealInFileManagerTitle(),
      onAction: () => {
        void showInFinder(result.output_path);
      },
    };
    toast.secondaryAction = {
      title: "Open Torrent File",
      onAction: () => {
        void open(result.output_path);
      },
    };
  } catch (error) {
    await showFailureToast(error, { title: "Failed to Download Torrent" });
  }
}

export async function handleAddBookmarkAction(topicId: number, forumId?: number): Promise<void> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Adding Bookmark",
    message: `Topic #${topicId}...`,
  });

  try {
    const prefs = getPreferenceValues<ExtensionPreferences>();
    await mutateBookmark(prefs, "add", topicId, forumId);
    toast.style = Toast.Style.Success;
    toast.title = "Bookmark Added";
    toast.message = `Saved topic #${topicId} to RuTracker bookmarks.`;
  } catch (error) {
    await showFailureToast(error, { title: "Failed to Add Bookmark" });
  }
}

interface RuTrackerCommonSectionProps {
  onRefresh?: () => void;
  showClearCache?: boolean;
  promoteCookies?: boolean;
  promotePreferences?: boolean;
  primaryRefresh?: boolean;
  onSessionUpdated?: () => void;
}

/** Shared refresh, Cookie Manager, RuTracker forum link, cache clear, and preferences actions. */
export function RuTrackerCommonSection({
  onRefresh,
  showClearCache = true,
  promoteCookies = false,
  promotePreferences = false,
  primaryRefresh = false,
  onSessionUpdated,
}: RuTrackerCommonSectionProps) {
  const forumUrl = getSafeForumUrl();

  function handleClearCache() {
    clearPublicCache();
    void showToast({
      style: Toast.Style.Success,
      title: "Public Cache Cleared",
      message: "Forum directory cache cleared.",
    });
    onRefresh?.();
  }

  const cookieManagerAction = (
    <Action.Push
      title="Manage Session Cookies"
      icon={Icon.Key}
      shortcut={promoteCookies ? undefined : modShortcut(["shift"], "u")}
      target={<CookieManagerForm onSaved={onSessionUpdated ?? onRefresh} />}
    />
  );

  // Never bind Cmd+, / Ctrl+, — Raycast reserves that globally for Extension Preferences.
  const preferencesAction = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );

  const hasPromotedPrimary = promoteCookies || promotePreferences;

  return (
    <ActionPanel.Section title="RuTracker">
      {promoteCookies && cookieManagerAction}
      {promotePreferences && preferencesAction}
      {onRefresh && (
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={primaryRefresh && !hasPromotedPrimary ? undefined : Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      )}
      {!promoteCookies && cookieManagerAction}
      <Action.OpenInBrowser
        title="Open RuTracker in Browser"
        icon={Icon.Globe}
        url={forumUrl}
        shortcut={modShortcut(["shift"], "g")}
      />
      {showClearCache && <Action title="Clear Public Cache" icon={Icon.Eraser} onAction={handleClearCache} />}
      {!promotePreferences && preferencesAction}
    </ActionPanel.Section>
  );
}

interface ErrorEmptyViewProps {
  error: unknown;
  onRefresh: () => void;
  onSessionUpdated?: () => void;
}

/** Consistent error empty state with Cookie Manager, Retry, and Extension Preferences actions. */
export function ErrorEmptyView({ error, onRefresh, onSessionUpdated }: ErrorEmptyViewProps) {
  const info = getErrorPresentation(error);
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={info.title}
      description={info.message}
      actions={
        <ActionPanel>
          <RuTrackerCommonSection
            onRefresh={onRefresh}
            onSessionUpdated={onSessionUpdated}
            promoteCookies={info.needsCookies}
            promotePreferences={!info.needsCookies && info.needsPreferences}
            primaryRefresh={!info.needsCookies && !info.needsPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
