import { openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { fetchAccount, hasApiKey } from "./lib/api";
import { MailvettedError } from "./lib/client";
import { creditsLabel, showCreditsInRootSearch } from "./verify-email";

export default async function CheckCreditsCommand() {
  if (!hasApiKey()) {
    await showFailureToast("Create a key at mailvetted.com under My account > API keys.", {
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
    await showFailureToast(error, {
      title: "Could not read the balance",
      primaryAction:
        error instanceof MailvettedError && error.needsKey
          ? { title: "Open Preferences", onAction: () => openExtensionPreferences() }
          : undefined,
    });
  }
}
