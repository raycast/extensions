import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Keyboard,
  launchCommand,
  LaunchProps,
  LaunchType,
  List,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect, useState } from "react";
import { ComposeForm } from "./components/ComposeForm";
import { changer, EmailSections, matches } from "./components/EmailList";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import * as bloop from "./lib/bloop";

/** Every account's inbox together, or one account's, newest first. */
export default function Inbox(props: LaunchProps<{ launchContext?: { account?: string; unreadOnly?: boolean } }>) {
  const { showPreview } = getPreferenceValues<Preferences>();
  // Opened from a widget, it starts on what was clicked: an account, unread only.
  const context = props.launchContext;
  const [account, setAccount] = useCachedState("inbox-account", "");
  const [unreadOnly, setUnreadOnly] = useCachedState("inbox-unread-only", false);
  useEffect(() => {
    if (context?.account !== undefined) setAccount(context.account);
    if (context?.unreadOnly !== undefined) setUnreadOnly(context.unreadOnly);
  }, []);
  const [filter, setFilter] = useState("");

  const { data: accounts } = useCachedPromise(bloop.listAccounts, [], { onError: () => undefined });
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    (account: string, unread: boolean) => bloop.listEmails({ account: account || undefined, unread }),
    [account, unreadOnly],
    { keepPreviousData: true, onError: toastUnlessSetup("Couldn't load your inbox", () => revalidate()) },
  );

  // Setup problems, and a failure with nothing to show, get a screen of their own rather than an empty list.
  if (needsSetup(error) || (error && !data)) {
    return <SetupNeeded error={error} onRetry={revalidate} title="Couldn't load your inbox" />;
  }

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
          try {
            await bloop.sync();
            revalidate();
          } catch (error) {
            await showFailureToast(error, { title: "Couldn't check for new mail" });
          }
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
                onAction={async () => {
                  try {
                    await launchCommand({
                      name: "search-mail",
                      type: LaunchType.UserInitiated,
                      arguments: { query: filter },
                    });
                  } catch (error) {
                    await showFailureToast(error, { title: "Couldn't open Search Mail" });
                  }
                }}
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
