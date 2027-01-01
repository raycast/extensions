import { Toast, openExtensionPreferences, showHUD, showToast } from "@raycast/api";
import { fetchAccount, hasApiKey } from "./lib/api";
import { MailvettedError } from "./lib/client";
import { creditsLabel, showCreditsInRootSearch } from "./verify-email";

export default async function CheckCreditsCommand() {
  if (!hasApiKey()) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Add your Mailvetted API key",
      primaryAction: { title: "Open Preferences", onAction: () => openExtensionPreferences() },
    });
    return;
  }
  try {
    const account = await fetchAccount();
    showCreditsInRootSearch(account);
    const label = creditsLabel(account) ?? "Unknown balance";
    await showHUD(account.test_key ? "Test key: sample results, no credits used" : `${label} left`);
  } catch (error) {
    showCreditsInRootSearch(undefined);
    await showToast({
      style: Toast.Style.Failure,
      title: error instanceof Error ? error.message : "Could not read the balance",
      primaryAction:
        error instanceof MailvettedError && error.needsKey
          ? { title: "Open Preferences", onAction: () => openExtensionPreferences() }
          : undefined,
    });
  }
}
