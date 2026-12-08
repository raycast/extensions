import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { mippedClient } from "../lib/client";
import {
  buildDirectCookieEntries,
  clearLocalStorageSession,
  parseCookieBundleInput,
  saveLocalStorageSession,
} from "../lib/cookies";
import { getErrorDescription } from "../lib/errors";
import { parseProxyUrl } from "../lib/urls";

interface CookieManagerFormValues {
  cookiePayload: string;
  xfUser: string;
  xfSession: string;
  cfClearance: string;
  userAgent: string;
  proxyUrl: string;
  verifyLive: boolean;
}

interface CookieManagerFormProps {
  onSaved?: () => void;
}

/**
 * Interactive multi-browser Session & Cookie Manager stored exclusively in Raycast's
 * encrypted LocalStorage (never plaintext Cache).
 */
export function CookieManagerForm({ onSaved }: CookieManagerFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<CookieManagerFormValues>({
    initialValues: {
      cookiePayload: "",
      xfUser: "",
      xfSession: "",
      cfClearance: "",
      userAgent: "",
      proxyUrl: "",
      verifyLive: true,
    },
    validation: {
      cookiePayload: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!trimmed) return undefined;
        try {
          const parsed = parseCookieBundleInput(trimmed);
          if (parsed.cookies.length === 0) {
            return "No valid mipped.com cookies found. Paste a Cookie header, Cookie-Editor JSON, Netscape cookies.txt, Copy as cURL, or DevTools Request Headers.";
          }
        } catch (err) {
          return err instanceof Error ? err.message : "Could not parse cookies.";
        }
        return undefined;
      },
      proxyUrl: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!trimmed) return undefined;
        try {
          parseProxyUrl(trimmed);
        } catch (err) {
          return err instanceof Error ? err.message : "Invalid HTTP/HTTPS proxy URL.";
        }
        return undefined;
      },
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      try {
        const rawPayload = values.cookiePayload.trim();
        const parsedBundle = rawPayload ? parseCookieBundleInput(rawPayload) : { cookies: [] };
        const directCookies = buildDirectCookieEntries({
          xfUser: values.xfUser,
          xfSession: values.xfSession,
          cfClearance: values.cfClearance,
        });

        const mergedCookies = [...parsedBundle.cookies, ...directCookies];
        if (mergedCookies.length === 0) {
          throw new Error(
            "Paste a cookie payload (Cookie header, JSON, cookies.txt, Copy as cURL, or Request Headers) or enter xf_user / xf_session below.",
          );
        }

        const effectiveUserAgent = values.userAgent.trim() || parsedBundle.userAgent;
        const effectiveProxyUrl = values.proxyUrl.trim() || parsedBundle.proxyUrl;
        if (effectiveProxyUrl) {
          parseProxyUrl(effectiveProxyUrl);
        }

        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Saving Session Cookies...",
        });

        await saveLocalStorageSession({
          cookies: mergedCookies,
          userAgent: effectiveUserAgent,
          proxyUrl: effectiveProxyUrl,
          account: parsedBundle.account,
        });

        if (values.verifyLive) {
          toast.title = "Verifying Mipped Session...";
          const status = await mippedClient.getSessionStatus(true);
          if (status.logged_in) {
            toast.style = Toast.Style.Success;
            toast.title = "Session Verified";
            toast.message = status.username
              ? `Signed in as ${status.username} (${status.cookie_names.length} cookies saved)`
              : `Signed in (${status.cookie_names.length} cookies saved)`;
          } else {
            toast.style = Toast.Style.Failure;
            toast.title = "Cookies Saved, Not Signed In";
            toast.message = "mipped.com treated this session as a guest. Check xf_user and xf_session values.";
          }
        } else {
          toast.style = Toast.Style.Success;
          toast.title = "Session Cookies Saved";
          toast.message = `Stored ${mergedCookies.length} cookie(s) in Raycast encrypted storage.`;
        }

        onSaved?.();
        pop();
      } catch (err) {
        const desc = getErrorDescription(err);
        await showFailureToast(err, { title: desc.title });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  async function handleClearSavedCookies() {
    if (submittingRef.current) return;
    const confirmed = await confirmAlert({
      title: "Clear Saved Session Cookies?",
      message:
        "This removes cookies saved in Raycast encrypted LocalStorage (including rotated cookie overlays). Extension Preferences cookies will still apply if configured.",
      primaryAction: {
        title: "Clear Cookies",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      await clearLocalStorageSession();
      await showToast({
        style: Toast.Style.Success,
        title: "Saved Cookies Cleared",
        message: "Returned to Extension Preferences or guest mode.",
      });
      onSaved?.();
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Clear Cookies" });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Configure Session Cookies"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Session Cookies" icon={Icon.CheckCircle} onSubmit={handleSubmit} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <ActionPanel.Section title="Session Reset">
            <Action
              title="Clear Saved Session Cookies"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => void handleClearSavedCookies()}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.Description
        title="Multi-Browser Cookie Import"
        text="Copy mipped.com cookies from any desktop browser (Chrome, Edge, Brave, Arc, Safari, Firefox, Zen, Opera, or Vivaldi) as a raw Cookie header, Cookie-Editor JSON, Netscape cookies.txt, JSON bundle (with user_agent/proxy), Copy as cURL, or DevTools Request Headers."
      />
      <Form.TextArea
        id="cookiePayload"
        title="Cookie Payload"
        placeholder="Cookie: xf_user=...; xf_session=... or Cookie-Editor JSON, cookies.txt, Copy as cURL, or Request Headers"
        info="Supports multi-line Netscape cookies.txt, JSON bundles, Copy as cURL (bash & Windows cmd), and DevTools Request Headers. Stored exclusively in Raycast encrypted LocalStorage."
        value={itemProps.cookiePayload.value}
        error={itemProps.cookiePayload.error}
        onChange={itemProps.cookiePayload.onChange}
        onBlur={itemProps.cookiePayload.onBlur}
      />
      <Form.Separator />
      <Form.PasswordField
        id="xfUser"
        title="xf_user (Optional)"
        placeholder="Direct xf_user cookie value"
        info="Optional direct XenForo xf_user cookie value (merged with any payload above)."
        value={itemProps.xfUser.value}
        error={itemProps.xfUser.error}
        onChange={itemProps.xfUser.onChange}
        onBlur={itemProps.xfUser.onBlur}
      />
      <Form.PasswordField
        id="xfSession"
        title="xf_session (Optional)"
        placeholder="Direct xf_session cookie value"
        value={itemProps.xfSession.value}
        error={itemProps.xfSession.error}
        onChange={itemProps.xfSession.onChange}
        onBlur={itemProps.xfSession.onBlur}
      />
      <Form.PasswordField
        id="cfClearance"
        title="cf_clearance (Optional)"
        placeholder="Optional Cloudflare cf_clearance cookie value"
        info="If Cloudflare challenges requests, pair cf_clearance with the matching browser User-Agent below or in Extension Preferences."
        value={itemProps.cfClearance.value}
        error={itemProps.cfClearance.error}
        onChange={itemProps.cfClearance.onChange}
        onBlur={itemProps.cfClearance.onBlur}
      />
      <Form.TextField
        id="userAgent"
        title="Bundle User-Agent (Optional)"
        placeholder="Optional browser User-Agent string"
        info="Auto-extracted from JSON bundles, Copy as cURL, or Request Headers if left blank."
        value={itemProps.userAgent.value}
        error={itemProps.userAgent.error}
        onChange={itemProps.userAgent.onChange}
        onBlur={itemProps.userAgent.onBlur}
      />
      <Form.TextField
        id="proxyUrl"
        title="Bundle Proxy URL (Optional)"
        placeholder="http://127.0.0.1:8080"
        info="Optional HTTP or HTTPS proxy URL (overridden if HTTP Proxy URL is set in Extension Preferences)."
        value={itemProps.proxyUrl.value}
        error={itemProps.proxyUrl.error}
        onChange={itemProps.proxyUrl.onChange}
        onBlur={itemProps.proxyUrl.onBlur}
      />
      <Form.Checkbox
        id="verifyLive"
        title="Verification"
        label="Verify live login status against mipped.com after saving"
        value={itemProps.verifyLive.value}
        onChange={itemProps.verifyLive.onChange}
      />
    </Form>
  );
}
