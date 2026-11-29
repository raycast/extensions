import { Action, ActionPanel, closeMainWindow, Color, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import { useSQL } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  ACCOUNTS_QUERY,
  AccountRow,
  accountName,
  databaseExists,
  DB_PATH,
  decodeEntities,
  MessageRow,
  messagesQuery,
} from "../lib/db";
import { composeMail, openMessage } from "../lib/posta";

const ALL_ACCOUNTS = "all";

const ACCOUNT_COLORS: Record<string, Color> = {
  blue: Color.Blue,
  green: Color.Green,
  indigo: Color.Purple,
  orange: Color.Orange,
  pink: Color.Magenta,
  purple: Color.Purple,
  red: Color.Red,
  yellow: Color.Yellow,
};

type Props = {
  unreadInboxOnly: boolean;
  searchBarPlaceholder: string;
};

export function MessageList({ unreadInboxOnly, searchBarPlaceholder }: Props) {
  const hasDatabase = databaseExists();
  const { includeHiddenAccounts } = getPreferenceValues<Preferences>();
  const [searchText, setSearchText] = useState("");
  const [accountId, setAccountId] = useState(ALL_ACCOUNTS);
  const [showingDetail, setShowingDetail] = useState(false);

  const accounts = useSQL<AccountRow>(DB_PATH, ACCOUNTS_QUERY, { execute: hasDatabase });
  const query = messagesQuery({
    accountId: accountId === ALL_ACCOUNTS ? undefined : accountId,
    search: searchText,
    unreadInboxOnly,
    includeHiddenAccounts,
    // Unread lists one row per conversation, so allow more rows to keep the list close to the count.
    limit: unreadInboxOnly ? 1000 : 200,
  });
  const messages = useSQL<MessageRow>(DB_PATH, query, { execute: hasDatabase });

  const accountsById = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a])), [accounts.data]);
  const showAccount = accountId === ALL_ACCOUNTS && accountsById.size > 1;

  if (messages.permissionView) return messages.permissionView;

  if (!hasDatabase) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Envelope}
          title="Posta's mail cache was not found"
          description="Install Posta, add a Gmail account and let it sync once."
        />
      </List>
    );
  }

  return (
    <List
      isLoading={messages.isLoading || accounts.isLoading}
      filtering={false}
      throttle
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={searchBarPlaceholder}
      isShowingDetail={showingDetail && (messages.data?.length ?? 0) > 0}
      searchBarAccessory={
        accountsById.size > 1 ? (
          <List.Dropdown tooltip="Account" storeValue onChange={setAccountId}>
            <List.Dropdown.Item title="All Accounts" value={ALL_ACCOUNTS} />
            {(accounts.data ?? []).map((account) => (
              <List.Dropdown.Item key={account.id} title={accountName(account)} value={account.id} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {messages.error ? (
        <List.EmptyView icon={Icon.Warning} title="Could not read Posta's mail" description={messages.error.message} />
      ) : (
        <List.EmptyView
          icon={Icon.Envelope}
          title={unreadInboxOnly ? "No unread mail" : searchText ? "No matching mail" : "No mail"}
        />
      )}
      {(messages.data ?? []).map((message) => (
        <MessageItem
          key={message.id}
          message={message}
          account={accountsById.get(message.accountId)}
          showAccount={showAccount}
          showingDetail={showingDetail}
          onToggleDetail={() => setShowingDetail((value) => !value)}
          onRefresh={messages.revalidate}
        />
      ))}
    </List>
  );
}

type ItemProps = {
  message: MessageRow;
  account: AccountRow | undefined;
  showAccount: boolean;
  showingDetail: boolean;
  onToggleDetail: () => void;
  onRefresh: () => void;
};

function MessageItem({ message, account, showAccount, showingDetail, onToggleDetail, onRefresh }: ItemProps) {
  const subject = message.subject.trim() || "(no subject)";
  const sender = message.senderName?.trim() || message.senderEmail;
  const snippet = decodeEntities(message.snippet);
  const date = new Date(message.sortDate);
  const validDate = !Number.isNaN(date.getTime());

  const accessories: List.Item.Accessory[] = [];
  if (!showingDetail) {
    if ((message.threadUnreadCount ?? 0) > 1) {
      accessories.push({
        text: String(message.threadUnreadCount),
        tooltip: `${message.threadUnreadCount} unread messages in this conversation`,
      });
    }
    if (message.hasAttachments) accessories.push({ icon: Icon.Paperclip, tooltip: "Has attachments" });
    if (message.isStarred)
      accessories.push({ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Starred" });
    if (showAccount && account) {
      accessories.push({ tag: { value: accountName(account), color: ACCOUNT_COLORS[account.colorName] } });
    }
    if (validDate) accessories.push({ date });
  }

  const markdown = `## ${escapeMarkdown(subject)}\n\n${escapeMarkdown(snippet)}`;

  return (
    <List.Item
      title={subject}
      subtitle={showingDetail ? undefined : sender}
      icon={message.isUnread ? { source: Icon.CircleFilled, tintColor: Color.Blue } : Icon.Envelope}
      accessories={accessories}
      detail={
        <List.Item.Detail
          markdown={markdown}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="From" text={sender} />
              {message.senderName ? <List.Item.Detail.Metadata.Label title="Email" text={message.senderEmail} /> : null}
              {validDate ? <List.Item.Detail.Metadata.Label title="Date" text={date.toLocaleString()} /> : null}
              {account ? <List.Item.Detail.Metadata.Label title="Account" text={accountName(account)} /> : null}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action
            title="Open in Posta"
            icon={Icon.Envelope}
            onAction={async () => {
              if (await openMessage(message.id)) await closeMainWindow();
            }}
          />
          <Action
            title={showingDetail ? "Hide Preview" : "Show Preview"}
            icon={Icon.Sidebar}
            shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
            onAction={onToggleDetail}
          />
          <Action
            title="New Mail to Sender"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={async () => {
              if (await composeMail({ to: message.senderEmail })) await closeMainWindow();
            }}
          />
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Sender Email"
              content={message.senderEmail}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard
              title="Copy Subject"
              content={subject}
              shortcut={Keyboard.Shortcut.Common.CopyName}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!<>|])/g, "\\$1");
}
