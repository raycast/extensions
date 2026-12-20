import { Action, ActionPanel, getPreferenceValues, Icon, Image, LaunchProps, List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect, useState } from "react";
import { changer, EmailSections, matches } from "./components/EmailList";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import * as bloop from "./lib/bloop";

/** The mailboxes besides the Inbox, as Bloop names them for its command line. */
const mailboxes: { value: string; title: string; icon: Image.ImageLike; empty: string }[] = [
  { value: "flagged", title: "Flagged", icon: Icon.Flag, empty: "Nothing flagged. Press ⇧⌘L on an email to flag it." },
  {
    value: "snoozed",
    title: "Snoozed",
    icon: Icon.Alarm,
    empty: "Nothing snoozed. Press ⇧⌘S on an email to snooze it.",
  },
  { value: "sent", title: "Sent", icon: Icon.Airplane, empty: "Nothing sent yet." },
  { value: "drafts", title: "Drafts", icon: Icon.Pencil, empty: "No drafts." },
  { value: "archive", title: "Archive", icon: Icon.Tray, empty: "Nothing archived yet." },
  { value: "spam", title: "Spam", icon: Icon.XMarkTopRightSquare, empty: "No spam. Nice." },
  { value: "all", title: "All Mail", icon: Icon.Envelope, empty: "No mail." },
];

/** Flagged, Snoozed, Sent, Drafts, Archive, Spam or All Mail, from every account or one. */
export default function BrowseMailbox(props: LaunchProps<{ launchContext?: { mailbox?: string; account?: string } }>) {
  const { showPreview } = getPreferenceValues<Preferences>();
  const [mailbox, setMailbox] = useCachedState("browse-mailbox", props.launchContext?.mailbox ?? "flagged");
  const [account, setAccount] = useCachedState("browse-account", "");
  // Opened from a widget, it starts on what that widget shows, whichever mailbox and account were shown last.
  useEffect(() => {
    if (props.launchContext?.mailbox) setMailbox(props.launchContext.mailbox);
    if (props.launchContext?.account !== undefined) setAccount(props.launchContext.account);
  }, []);
  const [filter, setFilter] = useState("");

  const { data: accounts } = useCachedPromise(bloop.listAccounts, [], { onError: () => undefined });
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    (mailbox: string, account: string) => bloop.listEmails({ mailbox, account: account || undefined }),
    [mailbox, account],
    { keepPreviousData: true, onError: toastUnlessSetup("Couldn't load that mailbox", () => revalidate()) },
  );

  // Setup problems, and a failure with nothing to show, get a screen of their own rather than an empty list.
  if (needsSetup(error) || (error && !data)) {
    return <SetupNeeded error={error} onRetry={revalidate} title="Couldn't load that mailbox" />;
  }

  const current = mailboxes.find((one) => one.value === mailbox) ?? mailboxes[0];
  const emails = data ?? [];
  const listActions = (
    <Action
      title="Reload"
      icon={Icon.ArrowClockwise}
      shortcut={{ modifiers: ["cmd", "opt"], key: "r" }}
      onAction={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showPreview && emails.some((email) => matches(email, filter))}
      filtering={false}
      searchText={filter}
      onSearchTextChange={setFilter}
      searchBarPlaceholder={`Filter ${current.title}…`}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Mailbox"
          value={`${mailbox}|${account}`}
          onChange={(value) => {
            const [next, nextAccount] = value.split("|");
            setMailbox(next);
            setAccount(nextAccount ?? "");
          }}
        >
          <List.Dropdown.Section title="All Accounts">
            {mailboxes.map((one) => (
              <List.Dropdown.Item key={one.value} title={one.title} value={`${one.value}|`} icon={one.icon} />
            ))}
          </List.Dropdown.Section>
          {accounts &&
            accounts.length > 1 &&
            accounts.map((one) => (
              <List.Dropdown.Section key={one.email} title={one.email}>
                {mailboxes.map((box) => (
                  <List.Dropdown.Item
                    key={box.value}
                    title={`${box.title} · ${one.email}`}
                    value={`${box.value}|${one.email}`}
                    icon={box.icon}
                  />
                ))}
              </List.Dropdown.Section>
            ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={current.icon}
        title={filter ? "No matches" : `${current.title} is empty`}
        description={filter ? `Nothing in the newest 50 of ${current.title} matches “${filter}”.` : current.empty}
        actions={<ActionPanel>{listActions}</ActionPanel>}
      />
      <EmailSections
        emails={emails}
        filter={filter}
        perspective={mailbox === "sent" || mailbox === "drafts" ? "to" : "from"}
        onChange={changer(mutate)}
        listActions={listActions}
      />
    </List>
  );
}
