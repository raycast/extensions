import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { getWildberriesClient } from "../api/client";
import {
  clearCookieOverlay,
  hasAntibotCookies,
  isAuthenticatedSession,
  parseCookieBundlePayload,
  saveStoredSession,
} from "../lib/cookies";
import { clearCooldownState } from "../lib/cooldown";
import { tryNormalizeGeoDest } from "../lib/urls";

interface SessionCookiesFormValues {
  rawCookies: string;
  userAgent: string;
  geoDest: string;
}

export interface SessionCookiesFormProps {
  initialUserAgent?: string;
  initialGeoDest?: number;
  onSaved?: () => void;
}

/** Pushed form to store Wildberries session cookies and optional metadata in encrypted LocalStorage. */
export function SessionCookiesForm({ initialUserAgent = "", initialGeoDest, onSaved }: SessionCookiesFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<SessionCookiesFormValues>({
    initialValues: {
      rawCookies: "",
      userAgent: initialUserAgent,
      geoDest: initialGeoDest !== undefined ? String(initialGeoDest) : "",
    },
    validation: {
      rawCookies: (value) => {
        const trimmed = value?.trim();
        if (!trimmed) {
          return "Paste your wildberries.ru cookies or Copy as cURL payload to save.";
        }
        try {
          const parsed = parseCookieBundlePayload(trimmed);
          if (parsed.cookies.length === 0 && !parsed.bearerToken) {
            return "No active wildberries.ru cookies or Bearer token found. Paste a Cookie header, Copy as cURL, Cookie-Editor JSON, session bundle, or Netscape cookies.txt.";
          }
        } catch (err) {
          return err instanceof Error ? err.message : "Could not parse cookies.";
        }
        return undefined;
      },
      geoDest: (value) => {
        const trimmed = value?.trim();
        if (!trimmed) return undefined;
        if (tryNormalizeGeoDest(trimmed) === null) {
          return "Enter a valid non-zero numeric dest ID (for example -1257786 for Moscow).";
        }
        return undefined;
      },
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const bundle = parseCookieBundlePayload(values.rawCookies);
        if (bundle.cookies.length === 0 && !bundle.bearerToken) {
          await showFailureToast("No valid active wildberries.ru cookies were parsed.", {
            title: "Invalid Cookie Input",
          });
          return;
        }

        const parsedDest = tryNormalizeGeoDest(values.geoDest);
        const mergedGeo = parsedDest !== null ? { ...(bundle.geo ?? {}), dest: parsedDest } : bundle.geo;

        const client = getWildberriesClient();
        client.invalidateSession();
        const nowIso = new Date().toISOString();
        await saveStoredSession({
          cookies: bundle.cookies,
          ...(bundle.bearerToken ? { bearerToken: bundle.bearerToken } : {}),
          ...(bundle.sessionId ? { sessionId: bundle.sessionId } : {}),
          userAgent: values.userAgent.trim() || bundle.userAgent || undefined,
          ...(bundle.proxy ? { proxy: bundle.proxy } : {}),
          ...(mergedGeo ? { geo: mergedGeo } : {}),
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
          ? `${bundle.cookies.length} cookies saved (signed-in session${antibot ? ", x_wbaas_token active" : ", x_wbaas_token missing"})`
          : `${bundle.cookies.length} guest cookies saved${antibot ? " (x_wbaas_token active)" : ""}`;

        await showToast({
          style: Toast.Style.Success,
          title: "Session Cookies Saved",
          message: summary,
        });
        onSaved?.();
        pop();
      } catch (err) {
        await showFailureToast(err, { title: "Failed to Save Session Cookies" });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Update Session Cookies"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Session Cookies" icon={Icon.Key} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Open Wildberries in Browser" url="https://www.wildberries.ru/" />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="How to Export Cookies"
        text="Sign in to wildberries.ru in any desktop browser (Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, LibreWolf, etc.) and copy your wildberries.ru cookies as a DevTools Cookie header, Copy as cURL (bash or Windows cmd), Cookie-Editor JSON, session JSON bundle, or Netscape cookies.txt."
      />
      <Form.TextArea
        title="Wildberries Cookies"
        placeholder="Cookie: x_wbaas_token=...; wbid-sdk-access-token=...; device_id=..."
        info="Only Wildberries cookies are kept. Saved in Raycast's encrypted LocalStorage and never written to plaintext cache."
        {...itemProps.rawCookies}
      />
      <Form.TextField
        title="Browser User-Agent"
        placeholder="Optional — leave empty to auto-match x_wbaas_token"
        info="Leave empty to automatically match the signed User-Agent embedded in x_wbaas_token (recommended to avoid HTTP 498)."
        {...itemProps.userAgent}
      />
      <Form.TextField
        title="Delivery Region Dest ID"
        placeholder="Optional — e.g. -1257786 (Moscow)"
        info="Optional regional destination ID for local prices and delivery times. Leave empty to use the bundle geo or Extension Preferences."
        {...itemProps.geoDest}
      />
    </Form>
  );
}
