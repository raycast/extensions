import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import type { Account } from "../accounts";
import { DEFAULT_REGION } from "../host";
import { openCommand } from "../launch";
import { apiTokensUrl } from "../urls";

/** Where to create a first token: the API Tokens page of the default region. */
export function newTokenUrl(): string {
  return apiTokensUrl({ host: `https://${DEFAULT_REGION}.constellawp.com` });
}

function manageAccounts() {
  return openCommand("manage-accounts");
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
