import { Action, ActionPanel, Icon, LaunchType, List, launchCommand, openExtensionPreferences } from "@raycast/api";
import type { Account } from "../accounts";
import { apiUrlOverride } from "../development";
import { DEFAULT_REGION, normalizeApiUrl } from "../host";
import { apiTokensUrl } from "../urls";

/** Where to create a first token: the development instance, or the default cell. */
export function newTokenUrl(): string {
  const override = apiUrlOverride();
  try {
    if (override) return apiTokensUrl({ host: normalizeApiUrl(override) });
  } catch {
    // An invalid override is reported on the account itself.
  }
  return apiTokensUrl({ host: `https://${DEFAULT_REGION}.constellawp.com` });
}

function manageAccounts() {
  return launchCommand({ name: "manage-accounts", type: LaunchType.UserInitiated });
}

const CONNECT_HELP =
  'Create an API token in ConstellaWP under Settings > API tokens ("Read and maintenance" to run backups and updates), then paste it in the extension preferences.';

/** Nothing configured yet. */
export function NoAccountView() {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Key}
        title="Connect Your ConstellaWP Account"
        description={CONNECT_HELP}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            <Action.OpenInBrowser title="Create API Token" url={newTokenUrl()} />
            <Action title="Manage Accounts" icon={Icon.Person} onAction={manageAccounts} />
          </ActionPanel>
        }
      />
    </List>
  );
}

/** An account that can't be used as is, for example a malformed token. */
export function AccountProblemView({ account }: { account: Account }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Check This Account"
      description={account.problem}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          <Action title="Manage Accounts" icon={Icon.Person} onAction={manageAccounts} />
        </ActionPanel>
      }
    />
  );
}
