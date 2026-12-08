import { useRef } from "react";
import { Action, Clipboard, Icon, type Keyboard, Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getWildberriesClient } from "../api/client";
import {
  clearCookieOverlay,
  hasAntibotCookies,
  isAuthenticatedSession,
  parseCookieBundlePayload,
  saveStoredSession,
} from "../lib/cookies";
import { clearCooldownState } from "../lib/cooldown";

export interface ImportCookiesFromClipboardActionProps {
  onImported?: () => void;
  shortcut?: Keyboard.Shortcut;
}

/**
 * One-click action that reads Wildberries cookies/tokens from the system clipboard
 * (Cookie header, Cookie-Editor JSON, JSON dict/bundle, HAR, Netscape cookies.txt,
 * Copy as cURL, or DevTools Request Headers), saves them to encrypted LocalStorage,
 * clears any active cooldown, and reloads the active session.
 */
export function ImportCookiesFromClipboardAction({ onImported, shortcut }: ImportCookiesFromClipboardActionProps) {
  const importingRef = useRef(false);

  async function handleImport() {
    if (importingRef.current) return;
    importingRef.current = true;
    try {
      const raw = (await Clipboard.readText())?.trim();
      if (!raw) {
        await showFailureToast(
          "Copy your wildberries.ru cookies from any desktop browser (DevTools Cookie header, Copy as cURL, Cookie-Editor JSON, or Netscape cookies.txt) and try again.",
          { title: "Clipboard Is Empty" },
        );
        return;
      }

      const bundle = parseCookieBundlePayload(raw);
      if (bundle.cookies.length === 0 && !bundle.bearerToken) {
        await showFailureToast(
          "No active wildberries.ru cookies or Bearer token were found in your clipboard. Copy a Cookie header, Copy as cURL, Cookie-Editor JSON, session bundle, or Netscape cookies.txt.",
          { title: "No Wildberries Cookies Found" },
        );
        return;
      }

      const client = getWildberriesClient();
      client.invalidateSession();
      const nowIso = new Date().toISOString();
      await saveStoredSession({
        cookies: bundle.cookies,
        ...(bundle.bearerToken ? { bearerToken: bundle.bearerToken } : {}),
        ...(bundle.sessionId ? { sessionId: bundle.sessionId } : {}),
        ...(bundle.userAgent ? { userAgent: bundle.userAgent } : {}),
        ...(bundle.proxy ? { proxy: bundle.proxy } : {}),
        ...(bundle.geo ? { geo: bundle.geo } : {}),
        ...(bundle.routeMapping ? { routeMapping: bundle.routeMapping } : {}),
        importedAt: nowIso,
        updatedAt: nowIso,
      });
      await clearCookieOverlay();
      await clearCooldownState();

      await client.reloadSession();

      const authed = isAuthenticatedSession({ cookies: bundle.cookies, bearerToken: bundle.bearerToken });
      const antibot = hasAntibotCookies(bundle.cookies);
      const summary = authed
        ? `${bundle.cookies.length} cookies imported (signed-in session${antibot ? ", x_wbaas_token active" : ", x_wbaas_token missing"})`
        : `${bundle.cookies.length} guest cookies imported${antibot ? " (x_wbaas_token active)" : ""}`;

      await showToast({
        style: Toast.Style.Success,
        title: "Session Cookies Imported",
        message: summary,
      });
      onImported?.();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Import Cookies from Clipboard" });
    } finally {
      importingRef.current = false;
    }
  }

  return (
    <Action title="Import Cookies from Clipboard" icon={Icon.Clipboard} shortcut={shortcut} onAction={handleImport} />
  );
}
