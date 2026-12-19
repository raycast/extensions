import { Action, ActionPanel, Color, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { fromOpenBloop, launch, problemActions, problemState, Widget } from "../lib/widget";

const colors = [Color.Blue, Color.Purple, Color.Orange, Color.Green, Color.Red, Color.Magenta];

/** How many are unread: across every inbox, then each account's. Clicking one opens it in Raycast. */
export default function UnreadMail() {
  const { data, isLoading, error } = useCachedPromise(() => fromOpenBloop(bloop.listAccounts), [], {
    keepPreviousData: true,
  });
  const problem = !data ? problemState(error) : undefined;
  const accounts = data ?? [];
  const total = accounts.reduce((sum, account) => sum + account.unread_in_inbox, 0);
  const most = Math.max(1, ...accounts.map((account) => account.unread_in_inbox));
  // A card holds 12: with All Inboxes first, 11 accounts, and All Inboxes says where the rest are.
  const shown = accounts.slice(0, accounts.length > 1 ? 11 : 12);
  const hidden = accounts.length - shown.length;

  return (
    <Widget.Stats isLoading={isLoading} actions={problem ? problemActions : undefined}>
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : (
        <Widget.EmptyState title="No accounts yet" subtitle="Add one in Bloop.email to see it here" />
      )}
      {!problem &&
        [
          accounts.length > 1 && (
            <Widget.Stats.Item
              key="all"
              id="all"
              title="All Inboxes"
              value={String(total)}
              isStale={!!error}
              tooltip={
                error
                  ? `Not updated: ${error.message}`
                  : hidden
                    ? `${hidden} more ${hidden === 1 ? "account" : "accounts"} in Inbox`
                    : undefined
              }
              actions={
                <ActionPanel>
                  <Action
                    title="Open Unread"
                    icon={Icon.Tray}
                    onAction={() => launch("inbox", { account: "", unreadOnly: true })}
                  />
                </ActionPanel>
              }
            />
          ),
          ...shown.map((account, index) => (
            <Widget.Stats.Item
              key={account.email}
              id={account.email}
              title={
                // "Gmail", "Outlook": unless two accounts share a provider, when the address tells them apart.
                accounts.filter((other) => other.provider === account.provider).length === 1 && account.provider
                  ? account.provider
                  : account.email
              }
              value={String(account.unread_in_inbox)}
              fraction={account.unread_in_inbox / most}
              color={colors[index % colors.length]}
              isStale={!!error}
              tooltip={error ? `Not updated: ${error.message}` : account.email}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Unread"
                    icon={Icon.Tray}
                    onAction={() => launch("inbox", { account: account.email, unreadOnly: true })}
                  />
                </ActionPanel>
              }
            />
          )),
        ].filter(Boolean)}
    </Widget.Stats>
  );
}
