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
import { fourPda } from "../lib/client";
import {
  buildAuthCookieEntries,
  clearLocalStorageCookies,
  parseCookiesAny,
  saveLocalStorageCookies,
} from "../lib/cookies";
import { getErrorDescription } from "../lib/errors";

interface SessionCookieFormValues {
  cookiePayload: string;
  memberId: string;
  passHash: string;
  cfClearance: string;
  verifyLive: boolean;
}

interface SessionCookieFormProps {
  onSaved?: () => void;
}

/**
 * Interactive cross-browser Session & Cookie Manager stored exclusively in Raycast's
 * encrypted LocalStorage (never plaintext Cache).
 */
export function SessionCookieForm({ onSaved }: SessionCookieFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<SessionCookieFormValues>({
    initialValues: {
      cookiePayload: "",
      memberId: "",
      passHash: "",
      cfClearance: "",
      verifyLive: true,
    },
    validation: {
      cookiePayload: (value) => {
        // Cross-field check happens in onSubmit; keep format validation crisp if provided.
        const trimmed = value?.trim() ?? "";
        if (!trimmed) return undefined;
        try {
          const parsed = parseCookiesAny(trimmed);
          if (parsed.length === 0) {
            return "No valid 4pda.to cookies found. Paste a Cookie header, Cookie-Editor JSON, or Netscape cookies.txt.";
          }
        } catch (err) {
          return err instanceof Error ? err.message : "Could not parse cookies.";
        }
        return undefined;
      },
      memberId: (value) => {
        const trimmed = value?.trim() ?? "";
        if (!trimmed) return undefined;
        if (!/^\d+$/.test(trimmed) || Number(trimmed) <= 0) {
          return "Member ID must be a positive integer.";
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
        const mid = values.memberId.trim();
        const passHash = values.passHash.trim();
        const cfClearance = values.cfClearance.trim();

        let cookies = rawPayload ? parseCookiesAny(rawPayload) : [];

        if (mid || passHash) {
          if (!mid || !passHash) {
            throw new Error("Provide both member_id and pass_hash when using direct token fields.");
          }
          const direct = buildAuthCookieEntries({
            memberId: mid,
            passHash,
            cfClearance: cfClearance || undefined,
          });
          cookies = [...cookies, ...direct];
        } else if (cfClearance && cookies.length > 0) {
          cookies = [...cookies, { name: "cf_clearance", value: cfClearance, domain: ".4pda.to", path: "/" }];
        }

        if (cookies.length === 0) {
          throw new Error(
            "Paste a Cookie header / Cookie-Editor JSON / Netscape cookies.txt, or fill in member_id and pass_hash.",
          );
        }

        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Saving Session Cookies...",
        });

        await saveLocalStorageCookies(cookies, "session-manager");

        if (values.verifyLive) {
          toast.title = "Verifying 4PDA Session...";
          const status = await fourPda.getSessionStatus(true);
          if (status.logged_in) {
            toast.style = Toast.Style.Success;
            toast.title = "Session Verified";
            toast.message = status.username
              ? `Signed in as ${status.username} (${status.cookie_names.length} cookies saved)`
              : `Signed in as member #${status.member_id ?? "?"} (${status.cookie_names.length} cookies saved)`;
          } else {
            toast.style = Toast.Style.Failure;
            toast.title = "Cookies Saved, Not Signed In";
            toast.message = "4PDA treated this session as guest. Check member_id and pass_hash values.";
          }
        } else {
          toast.style = Toast.Style.Success;
          toast.title = "Session Cookies Saved";
          toast.message = `Stored ${cookies.length} cookie(s) in Raycast encrypted storage.`;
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
        "This removes cookies stored in Raycast encrypted LocalStorage. Extension Preferences cookies (if configured) will still apply unless cleared there.",
      primaryAction: {
        title: "Clear Cookies",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      await clearLocalStorageCookies();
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
              onAction={handleClearSavedCookies}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.Description
        title="Cross-Browser Import"
        text="Copy 4pda.to cookies from any desktop browser (Chrome, Edge, Brave, Arc, Safari, Firefox, Zen, Opera, or Vivaldi) via DevTools Network Cookie header, Cookie-Editor JSON export, or Netscape cookies.txt — or enter member_id and pass_hash directly below."
      />
      <Form.TextArea
        id="cookiePayload"
        title="Cookie Payload"
        placeholder="Cookie: member_id=...; pass_hash=... or Cookie-Editor JSON or Netscape cookies.txt"
        info="Supports multi-line Netscape cookies.txt and JSON exports. Stored exclusively in Raycast encrypted LocalStorage (never plaintext Cache)."
        value={itemProps.cookiePayload.value}
        error={itemProps.cookiePayload.error}
        onChange={itemProps.cookiePayload.onChange}
        onBlur={itemProps.cookiePayload.onBlur}
      />
      <Form.Separator />
      <Form.TextField
        id="memberId"
        title="Member ID (Optional)"
        placeholder="e.g. 1234567"
        info="Numeric 4PDA member_id cookie value (use with pass_hash if not pasting a full cookie payload)."
        value={itemProps.memberId.value}
        error={itemProps.memberId.error}
        onChange={itemProps.memberId.onChange}
        onBlur={itemProps.memberId.onBlur}
      />
      <Form.PasswordField
        id="passHash"
        title="Pass Hash (Optional)"
        placeholder="32-character pass_hash cookie value"
        value={itemProps.passHash.value}
        error={itemProps.passHash.error}
        onChange={itemProps.passHash.onChange}
        onBlur={itemProps.passHash.onBlur}
      />
      <Form.PasswordField
        id="cfClearance"
        title="cf_clearance (Optional)"
        placeholder="Optional Cloudflare cf_clearance cookie value"
        info="If Cloudflare challenges requests, also set Custom User-Agent in Extension Preferences to match your browser."
        value={itemProps.cfClearance.value}
        error={itemProps.cfClearance.error}
        onChange={itemProps.cfClearance.onChange}
        onBlur={itemProps.cfClearance.onBlur}
      />
      <Form.Checkbox
        id="verifyLive"
        title="Verification"
        label="Verify live login status against 4pda.to after saving"
        value={itemProps.verifyLive.value}
        onChange={itemProps.verifyLive.onChange}
      />
    </Form>
  );
}
