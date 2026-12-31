import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  Toast,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import {
  clearStoredSessionBundle,
  parseCookieBundleInput,
  readStoredSessionBundle,
  saveStoredSessionBundle,
} from "../lib/cookies";
import { getSessionStatus } from "../lib/service";
import type { ExtensionPreferences, StoredSessionBundle } from "../lib/types";
import { normalizeSiteOrigin } from "../lib/urls";

interface CookieFormValues {
  cookies: string;
  userAgent: string;
  verifyAfterSave: boolean;
}

interface CookieManagerFormProps {
  onSaved?: () => void;
}

/**
 * Interactive Session & Cookie Manager form backed by Raycast's encrypted `LocalStorage`.
 * Accepts raw Cookie headers, Cookie-Editor JSON, Netscape cookies.txt, JSON objects, or bare bb_session tokens.
 */
export function CookieManagerForm({ onSaved }: CookieManagerFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [storedMeta, setStoredMeta] = useState<StoredSessionBundle | null>(null);
  const [isLoadingMeta, setIsLoadingMeta] = useState(true);

  useEffect(() => {
    let active = true;
    void readStoredSessionBundle()
      .then((bundle) => {
        if (active) setStoredMeta(bundle);
      })
      .finally(() => {
        if (active) setIsLoadingMeta(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const { handleSubmit, itemProps, setValue } = useForm<CookieFormValues>({
    initialValues: {
      cookies: "",
      userAgent: "",
      verifyAfterSave: true,
    },
    validation: {
      cookies: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Saving Session Cookies",
        message: "Parsing cookie payload...",
      });

      try {
        const prefs = getPreferenceValues<ExtensionPreferences>();
        const siteOrigin = normalizeSiteOrigin(prefs.siteOrigin);
        const parsedBundle = parseCookieBundleInput(values.cookies, siteOrigin);
        const parsed = parsedBundle.cookies;
        if (parsed.length === 0) {
          throw new Error(
            "No RuTracker cookies were detected. Paste a Cookie header, Cookie-Editor JSON, Netscape cookies.txt, or bare bb_session value.",
          );
        }

        const effectiveUa = values.userAgent.trim() || parsedBundle.userAgent;
        await saveStoredSessionBundle({
          cookies: parsed,
          ...(effectiveUa ? { userAgent: effectiveUa } : {}),
          ...(parsedBundle.proxyUrl ? { proxyUrl: parsedBundle.proxyUrl } : {}),
          ...(parsedBundle.account ? { account: parsedBundle.account } : {}),
        });

        if (values.verifyAfterSave) {
          toast.message = "Verifying session against RuTracker...";
          const status = await getSessionStatus(prefs, true);
          if (status.logged_in && status.username) {
            toast.style = Toast.Style.Success;
            toast.title = "Session Verified";
            toast.message = `Signed in as ${status.username} (${parsed.length} cookies saved).`;
          } else if (status.warning) {
            toast.style = Toast.Style.Success;
            toast.title = "Cookies Saved (Verification Warning)";
            toast.message = status.warning;
          } else {
            toast.style = Toast.Style.Success;
            toast.title = "Cookies Saved (Guest Session)";
            toast.message = `Saved ${parsed.length} cookies, but RuTracker did not report a logged-in account.`;
          }
        } else {
          toast.style = Toast.Style.Success;
          toast.title = "Session Cookies Saved";
          toast.message = `Saved ${parsed.length} cookies to encrypted LocalStorage.`;
        }

        onSaved?.();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Failed to Save Cookies" });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  useEffect(() => {
    if (storedMeta?.userAgent) {
      setValue("userAgent", storedMeta.userAgent);
    }
  }, [storedMeta, setValue]);

  async function handleClearSaved() {
    if (submittingRef.current) return;
    const confirmed = await confirmAlert({
      title: "Clear Saved Session Cookies?",
      message:
        "This removes cookies stored in Cookie Manager (encrypted LocalStorage). Extension Preferences cookies, if configured, will be used instead.",
      primaryAction: {
        title: "Clear Cookies",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      await clearStoredSessionBundle();
      setStoredMeta(null);
      await showToast({
        style: Toast.Style.Success,
        title: "Saved Cookies Cleared",
        message: "Removed stored session bundle from encrypted LocalStorage.",
      });
      onSaved?.();
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to Clear Cookies" });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  const storedSummary = storedMeta
    ? `${storedMeta.cookies.length} cookie(s): ${storedMeta.cookies.map((c) => c.name).join(", ")}${
        storedMeta.account?.username ? ` · Account: ${storedMeta.account.username}` : ""
      }`
    : "No cookies stored in Cookie Manager yet.";

  return (
    <Form
      isLoading={isLoadingMeta || isSubmitting}
      navigationTitle="Session & Cookie Manager"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Session Cookies" icon={Icon.CheckCircle} onSubmit={handleSubmit} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          {storedMeta && storedMeta.cookies.length > 0 && (
            <Action
              title="Clear Saved Cookies"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={handleClearSaved}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description title="Encrypted Storage" text={storedSummary} />
      <Form.Description
        title="How to Export Cookies"
        text="Sign in to RuTracker in any desktop browser (Chrome, Edge, Brave, Arc, Safari, Firefox, Zen, Opera, Vivaldi, etc.), complete any Cloudflare check if shown, then copy the Request Cookie header from DevTools Network, export Cookie-Editor JSON, export Netscape cookies.txt, or paste your bare bb_session value."
      />
      <Form.TextArea
        title="Session Cookies"
        placeholder="bb_session=...; cf_clearance=...  (or Cookie-Editor JSON / Netscape cookies.txt / bare bb_session)"
        info="Stored only in Raycast's encrypted LocalStorage — never written to plaintext Cache. Existing cookie values are intentionally not pre-filled."
        {...itemProps.cookies}
      />
      <Form.TextField
        title="Browser User-Agent"
        placeholder="Optional — paste navigator.userAgent from the same browser"
        info="Cloudflare binds cf_clearance cookies to your browser's exact User-Agent. Leave empty to use your Extension Preferences User-Agent or default."
        {...itemProps.userAgent}
      />
      <Form.Checkbox
        title="Verification"
        label="Verify session against RuTracker after saving"
        {...itemProps.verifyAfterSave}
      />
    </Form>
  );
}
