import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  Toast,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { mippedClient } from "../lib/client";
import { parseCookieBundleInput, saveLocalStorageSession } from "../lib/cookies";
import { getErrorDescription } from "../lib/errors";
import { modShortcut } from "../lib/markdown";
import { CookieManagerForm } from "./CookieManagerForm";

/**
 * One-click import of Mipped cookies (and optional User-Agent / proxy metadata from JSON bundles,
 * Copy as cURL, or DevTools Request Headers) directly from the system clipboard into encrypted LocalStorage.
 */
export async function importCookiesFromClipboard(onImported?: () => void): Promise<boolean> {
  try {
    const raw = (await Clipboard.readText())?.trim() ?? "";
    if (!raw) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Clipboard Is Empty",
        message:
          "Copy a Cookie header, Cookie-Editor JSON, Netscape cookies.txt, or Copy as cURL from your browser first.",
      });
      return false;
    }

    const parsed = parseCookieBundleInput(raw);
    if (parsed.cookies.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No Mipped Cookies Found",
        message: "Clipboard text did not contain recognized mipped.com cookies.",
      });
      return false;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Importing Mipped Cookies...",
    });

    await saveLocalStorageSession({
      cookies: parsed.cookies,
      userAgent: parsed.userAgent,
      proxyUrl: parsed.proxyUrl,
      account: parsed.account,
    });

    toast.title = "Verifying Mipped Session...";
    try {
      const status = await mippedClient.getSessionStatus(true);
      if (status.logged_in) {
        toast.style = Toast.Style.Success;
        toast.title = "Session Imported & Verified";
        toast.message = status.username
          ? `Signed in as ${status.username} (${status.cookie_names.length} cookies)`
          : `Signed in (${status.cookie_names.length} cookies saved)`;
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "Cookies Imported (Guest Session)";
        toast.message = `Saved ${parsed.cookies.length} cookie(s), but mipped.com did not verify a signed-in user.`;
      }
    } catch (verifyErr) {
      const desc = getErrorDescription(verifyErr);
      toast.style = Toast.Style.Failure;
      toast.title = "Cookies Saved, Verification Failed";
      toast.message = desc.message;
    }

    onImported?.();
    return true;
  } catch (err) {
    const desc = getErrorDescription(err);
    await showFailureToast(err, { title: desc.title });
    return false;
  }
}

interface ExtensionActionSectionProps {
  onRefresh?: () => void;
  /** Set true only when Refresh is the first action in an EmptyView (omits redundant shortcut). */
  primaryRefresh?: boolean;
  /** Promote cookie setup actions to top priority in unauthenticated EmptyViews. */
  promoteCookies?: boolean;
  onSessionUpdated?: () => void;
}

export function ExtensionActionSection({
  onRefresh,
  primaryRefresh = false,
  promoteCookies = false,
  onSessionUpdated,
}: ExtensionActionSectionProps) {
  if (promoteCookies) {
    return (
      <ActionPanel.Section title="Mipped Session">
        <Action.Push
          title="Configure Session Cookies"
          icon={Icon.Key}
          target={<CookieManagerForm onSaved={onSessionUpdated} />}
        />
        {onRefresh ? (
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onRefresh} />
        ) : (
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        )}
        <Action
          title="Import Cookies from Clipboard"
          icon={Icon.Clipboard}
          shortcut={modShortcut(["shift"], "i")}
          onAction={() => void importCookiesFromClipboard(onSessionUpdated)}
        />
        {onRefresh && (
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        )}
      </ActionPanel.Section>
    );
  }

  return (
    <ActionPanel.Section title="Mipped Session">
      {onRefresh && (
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={primaryRefresh ? undefined : Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      )}
      <Action.Push
        title="Configure Session Cookies"
        icon={Icon.Key}
        shortcut={modShortcut(["shift"], "k")}
        target={<CookieManagerForm onSaved={onSessionUpdated} />}
      />
      <Action
        title="Import Cookies from Clipboard"
        icon={Icon.Clipboard}
        shortcut={modShortcut(["shift"], "i")}
        onAction={() => void importCookiesFromClipboard(onSessionUpdated)}
      />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
}
