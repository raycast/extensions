import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { can } from "./accounts";
import { withConstellaWP } from "./auth";
import AccountDropdown from "./components/AccountDropdown";
import ActivityList from "./components/ActivityList";
import { AccountProblemView, NoAccountView } from "./components/NoAccount";
import { useAccounts } from "./hooks/useAccounts";
import { apiTokensUrl } from "./urls";

function Activity() {
  const { accounts, account, isLoading, select } = useAccounts();

  if (!isLoading && accounts.length === 0) return <NoAccountView />;
  if (!account) return <List isLoading />;

  const dropdown =
    accounts.length > 1 ? <AccountDropdown accounts={accounts} value={account.id} onChange={select} /> : undefined;

  if (account.problem || !can(account, "jobs:read")) {
    return (
      <List searchBarAccessory={dropdown}>
        {account.problem ? (
          <AccountProblemView account={account} />
        ) : (
          <List.EmptyView
            icon={Icon.Key}
            title="Missing Access"
            description={
              'This API token can\'t read jobs. Create one with the "Read only" or "Read and maintenance" access.'
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open API Tokens" url={apiTokensUrl(account)} />
              </ActionPanel>
            }
          />
        )}
      </List>
    );
  }

  // Keyed by account: switching accounts starts a fresh list.
  return <ActivityList key={account.id} account={account} searchBarAccessory={dropdown} />;
}

export default withConstellaWP(Activity);
