import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import React, { createContext, useContext, useSyncExternalStore } from "react";
import { AccountError, GmailAccount } from "../gmail-auth";
import { GmailSession } from "../gmail-session";

export const GmailContext = createContext<GmailSession | null>(null);

const accountListProps = {
  navigationTitle: "Manage Gmail Accounts",
  searchBarPlaceholder: "Search Gmail accounts…",
};

export function ManageGmailAction() {
  const session = useContext(GmailContext);
  if (!session?.enabled) return null;
  return (
    <Action.Push title="Manage Gmail Accounts" icon={Icon.TwoPeople} target={<GmailAccounts session={session} />} />
  );
}

function SettingsAction() {
  return <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />;
}

function ConnectAction({ session, account }: { session: GmailSession; account?: GmailAccount }) {
  async function connect() {
    try {
      const email = await session.connect(account);
      if (email) await showToast({ style: Toast.Style.Success, title: "Gmail Connected", message: email });
    } catch (error) {
      if (error instanceof Error && /cancel/i.test(error.message)) return;
      // The toast can name an inbox, but its error report must omit addresses and provider responses.
      await showFailureToast(new Error("Could not connect to Gmail."), {
        title: "Could Not Connect Gmail",
        message:
          error instanceof AccountError
            ? error.message
            : "Check your client ID, Gmail API access and Google test users.",
      });
    }
  }
  return (
    <Action
      title={account ? "Reconnect Gmail Account" : "Add Gmail Account"}
      icon={account ? Icon.RotateClockwise : Icon.AddPerson}
      onAction={connect}
    />
  );
}

export function GmailSetupActions({ session }: { session: GmailSession }) {
  const state = session.getSnapshot();
  return (
    <ActionPanel>
      {!state.hasClientId ? (
        <SettingsAction />
      ) : state.failed ? (
        <Action title="Retry Loading Accounts" icon={Icon.RotateClockwise} onAction={() => session.start()} />
      ) : !state.loading && !state.accounts.length ? (
        <ConnectAction session={session} />
      ) : null}
      <ManageGmailAction />
    </ActionPanel>
  );
}

function GmailAccounts({ session }: { session: GmailSession }) {
  const { pop } = useNavigation();
  const { accounts, busy, loading, failed, hasClientId } = useSyncExternalStore(session.subscribe, session.getSnapshot);

  async function remove(account: GmailAccount) {
    if (
      busy ||
      !(await confirmAlert({
        title: `Remove ${account.email || "Gmail account"}?`,
        message: "This removes its login and results from Code Finder on this Mac. Your emails stay in Gmail.",
        primaryAction: { title: "Remove Account", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      await session.remove(account.id);
    } catch {
      await showFailureToast(new Error("Reopen Manage Gmail Accounts and try again."), {
        title: "Could Not Remove Gmail Account",
      });
    }
  }

  if (loading) return <List {...accountListProps} isLoading />;

  if (!hasClientId || failed) {
    return (
      <List {...accountListProps}>
        <List.EmptyView
          icon={Icon.Gear}
          title={failed ? "Could Not Load Accounts" : "Set Up Gmail"}
          description={
            failed
              ? "Try loading your accounts again."
              : "Paste one Gmail OAuth Client ID in extension settings, then reopen View 2FA Codes."
          }
          actions={
            <ActionPanel>
              {failed && <Action title="Retry" icon={Icon.RotateClockwise} onAction={() => session.start()} />}
              <SettingsAction />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List {...accountListProps} isLoading={busy}>
      {accounts.length > 0 && (
        <List.Section title="Gmail Accounts" subtitle={String(accounts.length)}>
          {accounts.map((account) => {
            const ok = account.status === "Connected";
            const checking = account.status === "Checking";
            const reconnect = account.status === "Reconnect";
            return (
              <List.Item
                key={account.id}
                id={account.id}
                title={account.email || "Original Google Account"}
                icon={Icon.Person}
                accessories={[
                  {
                    text: account.status,
                    icon: {
                      source: ok ? Icon.CheckCircle : checking ? Icon.Clock : Icon.ExclamationMark,
                      tintColor: ok ? Color.Green : checking ? Color.SecondaryText : Color.Orange,
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    {reconnect && <ConnectAction session={session} account={account} />}
                    {account.status === "Check settings" && <SettingsAction />}
                    <Action title="View 2FA Codes" icon={Icon.ArrowLeft} onAction={pop} />
                    <ConnectAction session={session} />
                    <ActionPanel.Section>
                      <Action
                        title="Remove Gmail Account"
                        icon={Icon.RemovePerson}
                        style={Action.Style.Destructive}
                        onAction={() => remove(account)}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
      <List.Section title="Actions">
        <List.Item
          id="add"
          icon={Icon.AddPerson}
          title="Add Gmail Account"
          actions={
            <ActionPanel>
              <ConnectAction session={session} />
              <SettingsAction />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
