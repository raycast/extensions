import { Action, ActionPanel, Icon, Keyboard, Toast, openExtensionPreferences, showToast } from "@raycast/api";
import { clearPublicCache } from "../lib/cache";
import { modShortcut } from "../lib/markdown";
import { SITE_ORIGIN } from "../lib/urls";
import { SessionCookieForm } from "./SessionCookieForm";

interface ExtensionActionSectionProps {
  onRefresh?: () => void;
  onSessionChanged?: () => void;
  showClearCache?: boolean;
  promoteAuthSetup?: boolean;
  primaryRefresh?: boolean;
  webUrl?: string;
}

/** Shared refresh, session cookie setup, cache clear, and Extension Preferences actions. */
export function ExtensionActionSection({
  onRefresh,
  onSessionChanged,
  showClearCache = false,
  promoteAuthSetup = false,
  primaryRefresh = false,
  webUrl = SITE_ORIGIN,
}: ExtensionActionSectionProps) {
  function handleClearCache() {
    clearPublicCache();
    void showToast({
      style: Toast.Style.Success,
      title: "Public Cache Cleared",
      message: "Forum directory cache has been cleared.",
    });
    onRefresh?.();
  }

  const configureCookiesAction = (
    <Action.Push
      title="Configure Session Cookies"
      icon={Icon.Key}
      shortcut={promoteAuthSetup ? undefined : modShortcut(["shift"], "k")}
      target={<SessionCookieForm onSaved={onSessionChanged ?? onRefresh} />}
    />
  );

  const preferencesAction = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );

  return (
    <ActionPanel.Section title="4PDA">
      {promoteAuthSetup && configureCookiesAction}
      {promoteAuthSetup && preferencesAction}
      {onRefresh && (
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={primaryRefresh && !promoteAuthSetup ? undefined : Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      )}
      {!promoteAuthSetup && configureCookiesAction}
      <Action.OpenInBrowser title="Open 4PDA Website" icon={Icon.Globe} url={webUrl} />
      {showClearCache && <Action title="Clear Forum Directory Cache" icon={Icon.Trash} onAction={handleClearCache} />}
      {!promoteAuthSetup && preferencesAction}
    </ActionPanel.Section>
  );
}
