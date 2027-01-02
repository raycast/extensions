import { Action, Clipboard, Icon, Toast, getPreferenceValues, showToast } from "@raycast/api";
import { useRef } from "react";

import { generateStrongPassword } from "../generate-password";
import { type ExpirationOption, PsstlinkError, createSecretLink } from "../psstlink-api";
import type { ShareLinkFormValues } from "../types";

export default function CreateLinkAction() {
  const isSubmittingRef = useRef(false);

  async function handleSubmit(values: ShareLinkFormValues) {
    if (isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;

    const rawSecret = values.secret ?? "";
    const passphrase = values.passphrase !== undefined && values.passphrase.length > 0 ? values.passphrase : undefined;
    const expiration = (values.expiration ?? "1h") as ExpirationOption;

    const { baseUrl } = getPreferenceValues<Preferences>();
    const origin = baseUrl.trim() || "https://psstlink.com";

    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating one-time link" });

    try {
      const secret = rawSecret.length === 0 ? generateStrongPassword() : rawSecret;
      const { link } = await createSecretLink(
        {
          secret,
          expiration,
          passphrase,
        },
        origin,
      );

      await Clipboard.copy(link, { concealed: true });

      toast.style = Toast.Style.Success;
      toast.title = "Secret link created";
      toast.message =
        rawSecret.length === 0
          ? "Random secret generated — full URL copied to clipboard"
          : "Full URL copied to clipboard (includes # key)";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to create PsstLink";
      toast.message =
        error instanceof PsstlinkError ? error.message : error instanceof Error ? error.message : String(error);
    } finally {
      isSubmittingRef.current = false;
    }
  }

  return <Action.SubmitForm icon={Icon.Link} title="Create Link" onSubmit={handleSubmit} />;
}
