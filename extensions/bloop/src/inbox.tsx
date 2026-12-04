import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
} from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import { ComposeForm } from "./components/ComposeForm";
import { changer, EmailSections, matches } from "./components/EmailList";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import * as bloop from "./lib/bloop";

/** Every account's inbox together, or one account's, newest first. */
export default function Inbox() {
  const { showPreview } = getPreferenceValues<Preferences>();
  const [account, setAccount] = useCachedState("inbox-account", "");
  const [unreadOnly, setUnreadOnly] = useCachedState("inbox-unread-only", false);
  const [filter, setFilter] = useState("");

  const { data: accounts } = useCachedPromise(bloop.listAccounts, [], { onError: () => undefined });
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    (account: string, unread: boolean) => bloop.listEmails({ account: account || undefined, unread }),
    [account, unreadOnly],
    { keepPreviousData: true, onError: toastUnlessSetup("Couldn't load your inbox") },
  );

  if (needsSetup(error)) return <SetupNeeded error={error} onRetry={revalidate} />;

  const emails = data ?? [];
  const listActions = (
    <>
      <Action
        title={unreadOnly ? "Show All Emails" : "Show Unread Only"}
        icon={unreadOnly ? Icon.Envelope : Icon.CircleFilled}
        shortcut={{ modifiers: ["cmd", "opt"], key: "u" }}
        onAction={() => setUnreadOnly(!unreadOnly)}
      />
      <Action.Push
        title="Compose Email"
        icon={Icon.NewDocument}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<ComposeForm mode="new" onSent={revalidate} />}
      />
      <Action
        title="Check for New Mail"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd", "opt"], key: "r" }}
        onAction={async () => {
          await bloop.sync().catch(() => undefined);
          revalidate();
        }}
      />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showPreview && emails.some((email) => matches(email, filter))}
      filtering={false}
      searchText={filter}
      onSearchTextChange={setFilter}
      searchBarPlaceholder={unreadOnly ? "Filter unread emails…" : "Filter emails…"}
      navigationTitle={unreadOnly ? "Inbox · Unread" : "Inbox"}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Show"
          value={`${account}|${unreadOnly ? "unread" : "all"}`}
          onChange={(value) => {
            const [nextAccount, show] = value.split("|");
            setAccount(nextAccount);
            setUnreadOnly(show === "unread");
          }}
        >
          <List.Dropdown.Section title="All Inboxes">
            <List.Dropdown.Item title="All Inboxes" value="|all" icon={Icon.Tray} />
            <List.Dropdown.Item title="Unread" value="|unread" icon={Icon.CircleFilled} />
          </List.Dropdown.Section>
          {accounts &&
            accounts.length > 1 &&
            accounts.map((one) => (
              <List.Dropdown.Section key={one.email} title={one.email}>
                <List.Dropdown.Item title={one.email} value={`${one.email}|all`} icon={Icon.Person} />
                <List.Dropdown.Item
                  title={`Unread · ${one.email}${one.unread_in_inbox ? ` (${one.unread_in_inbox})` : ""}`}
                  value={`${one.email}|unread`}
                  icon={Icon.CircleFilled}
                />
              </List.Dropdown.Section>
            ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.CheckCircle}
        title={filter ? "No matches" : unreadOnly ? "Nothing unread" : "You're all caught up"}
        description={
          filter
            ? "These are the newest 50 emails. Search Mail looks through all of them."
            : unreadOnly
              ? "Choose All Inboxes at the top right to see every email."
              : "Your inbox is empty."
        }
        actions={
          <ActionPanel>
            {filter && (
              <Action
                title={`Search All Mail for “${filter}”`}
                icon={Icon.MagnifyingGlass}
                onAction={() =>
                  launchCommand({ name: "search-mail", type: LaunchType.UserInitiated, arguments: { query: filter } })
                }
              />
            )}
            {listActions}
          </ActionPanel>
        }
      />
      <EmailSections emails={emails} filter={filter} onChange={changer(mutate)} listActions={listActions} />
    </List>
  );
}
