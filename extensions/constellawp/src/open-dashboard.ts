import { open, openExtensionPreferences, showHUD } from "@raycast/api";
import { getDefaultAccountId, loadAccounts, pickDefaultAccount } from "./accounts";
import { preferenceToken, withConstellaWP } from "./auth";
import { dashboardUrl } from "./urls";

/** Opens the dashboard of the default account, in its own cell. */
async function openDashboard() {
  const accounts = await loadAccounts(preferenceToken());
  const account = pickDefaultAccount(accounts, await getDefaultAccountId());

  if (!account) {
    await showHUD("Add your ConstellaWP API token first");
    await openExtensionPreferences();
    return;
  }

  if (account.problem) {
    await showHUD(account.problem);
    await openExtensionPreferences();
    return;
  }

  await open(dashboardUrl(account));
}

export default withConstellaWP(openDashboard);
