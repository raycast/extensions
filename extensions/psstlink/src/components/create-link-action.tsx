import { Action, Clipboard, Icon, Toast, getPreferenceValues, showToast } from "@raycast/api";

import { generateStrongPassword } from "../generate-password";
import { type ExpirationOption, PsstlinkError, createSecretLink } from "../psstlink-api";
import type { ShareLinkFormValues } from "../types";

type Preferences = {
  baseUrl: string;
};

export default function CreateLinkAction() {
  async function handleSubmit(values: ShareLinkFormValues) {
    const secretInput = values.secret?.trim();
    const passphrase = values.passphrase?.trim();
    const expiration = (values.expiration ?? "1h") as ExpirationOption;

    const { baseUrl } = getPreferenceValues<Preferences>();
    const origin = baseUrl.trim() || "https://psstlink.com";

    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating one-time link" });

    try {
      const secret = secretInput || generateStrongPassword();
      const { link } = await createSecretLink(
        {
          secret,
          expiration,
          passphrase: passphrase || undefined,
        },
        origin,
      );

      await Clipboard.copy(link);

      toast.style = Toast.Style.Success;
      toast.title = "Secret link created";
      toast.message = secretInput
        ? "Full URL copied to clipboard (includes # key)"
        : "Random secret generated — full URL copied to clipboard";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to create PsstLink";
      toast.message =
        error instanceof PsstlinkError ? error.message : error instanceof Error ? error.message : String(error);
    }
  }

  return <Action.SubmitForm icon={Icon.Link} title="Create Link" onSubmit={handleSubmit} />;
}
