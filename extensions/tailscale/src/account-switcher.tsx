import { Action, ActionPanel, Color, Icon, List, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { useCliPromise } from "./hooks/useCliPromise";
import { showFailure } from "./lib/errors";
import { type Account, accountLabeler, getAccounts, switchAccount } from "./lib/tailscale";

const activeIcon = { source: Icon.PersonCircle, tintColor: Color.Green };
const inactiveIcon = { source: Icon.PersonCircle };

async function switchTo(account: Account, label: string) {
  await showToast({ style: Toast.Style.Animated, title: "Switching user account", message: label });
  try {
    await switchAccount(account);
    await showHUD(`Active Tailscale user is ${label}`);
    await popToRoot();
  } catch (error) {
    await showFailure(error, "Couldn’t switch accounts");
  }
}

export default function AccountSwitchList() {
  const { data: accounts, isLoading, errorView } = useCliPromise(getAccounts);
  const label = accountLabeler(accounts ?? []);

  return (
    <List isLoading={isLoading}>
      {errorView("Couldn’t load accounts") ??
        [...(accounts ?? [])]
          .sort((a, b) => Number(a.active) - Number(b.active))
          .map((account) => (
            <List.Item
              key={account.id}
              title={account.name}
              subtitle={account.tailnet}
              icon={account.active ? activeIcon : inactiveIcon}
              actions={
                <ActionPanel>
                  <Action title="Switch to User" onAction={() => switchTo(account, label(account))} />
                </ActionPanel>
              }
            />
          ))}
    </List>
  );
}
