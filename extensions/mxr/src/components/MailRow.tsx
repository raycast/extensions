import { Action, ActionPanel, Color, Icon, List, openExtensionPreferences } from "@raycast/api";
import type { AccountTag, useAccountBadge } from "./accountBadge";
import { senderFace } from "./faces";
import { MailPane, type Pane, PaneAction, type Preview, searchRowId } from "./pane";
import { SyncAction, type SyncNow } from "./SyncAction";
import { useMailList } from "./useMailList";
import { useState } from "react";
import { BridgeError } from "../bridge/client";
import { type MailRow, searchMail } from "../bridge/mail";
import { useRestartCommandSession } from "./session";
import { ReplyForm } from "./ReplyForm";
import { ReadAction } from "./ThreadDetail";
import { arrival } from "./time";
import { useWebBase, web } from "./web";
import { keyFor } from "./keys";

const MIN_QUERY = 2;

export const UNREAD: List.Item.Accessory = {
  icon: { source: Icon.CircleFilled, tintColor: Color.Blue },
  tooltip: "Unread",
};

export function MailRowItem({
  row,
  id,
  webPath,
  badge = [],
  account,
  pane,
  preview,
  sync,
  onChange,
}: {
  row: MailRow;
  id?: string;
  badge?: List.Item.Accessory[];
  account?: AccountTag;
  pane?: Pane;
  preview?: Preview;
  sync?: SyncNow;
  webPath?: string;
  onChange?: () => void;
}) {
  const webBase = useWebBase();
  const path = webPath ?? web.search(row.thread_id);
  const count = row.message_count ?? 1;
  const itemId = id ?? row.thread_id;
  return (
    <List.Item
      key={row.thread_id}
      id={itemId}
      icon={senderFace(row.sender, row.sender_detail)}
      title={row.sender}
      subtitle={pane?.showing ? undefined : row.subject}
      keywords={[row.subject, row.sender_detail ?? "", row.snippet]}
      accessories={
        pane?.showing
          ? undefined
          : [
              ...(row.unread ? [UNREAD] : []),
              ...badge,
              ...(row.starred ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Starred" }] : []),
              ...(row.has_attachments ? [{ icon: Icon.Paperclip, tooltip: "Attachments" }] : []),
              ...(count > 1 ? [{ text: String(count), tooltip: `${count} messages` }] : []),
              arrival(row.date),
            ]
      }
      detail={
        pane?.showing ? (
          <MailPane
            subject={row.subject}
            fromName={row.sender}
            fromEmail={row.sender_detail}
            date={row.date}
            account={account}
            unread={row.unread}
            preview={pane.selected === itemId ? preview : undefined}
            fallback={row.snippet}
          />
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <ReadAction
              threadId={row.thread_id}
              webPath={path}
              replyTo={{ messageId: row.id, to: row.sender }}
              onChange={onChange}
            />
            <Action.Push
              title="Reply"
              icon={Icon.Reply}
              shortcut={keyFor("mail.reply")}
              target={<ReplyForm threadId={row.thread_id} messageId={row.id} to={row.sender} onSent={onChange} />}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {webBase && (
              <Action.OpenInBrowser title="Open in mxr" url={`${webBase}${path}`} shortcut={keyFor("list.open")} />
            )}
            {pane ? <PaneAction pane={pane} /> : null}
            {sync ? <SyncAction sync={sync} /> : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function RetryActions({ retry }: { retry: () => void }) {
  return (
    <ActionPanel>
      <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

export function MailLoadError({ error, retry }: { error: Error; retry: () => void }) {
  const restartSession = useRestartCommandSession();
  const selectionChanged = error instanceof BridgeError && error.code === "selection_changed";
  const onRetry = () => {
    if (selectionChanged && restartSession) {
      restartSession();
      return;
    }
    retry();
  };
  return (
    <List.EmptyView
      title="Could not load mail"
      description={error.message}
      icon={Icon.ExclamationMark}
      actions={<RetryActions retry={onRetry} />}
    />
  );
}

export function useMailSearch(account: string | undefined) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const searching = q.length >= MIN_QUERY;
  const { data, error, isLoading, revalidate } = useMailList(
    (text: string, scope: string | undefined) => searchMail(text, scope, 0),
    [q, account],
    searching,
  );
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return {
    searching,
    error: searching ? error : undefined,
    isLoading: searching && isLoading,
    revalidate,
    /** For the List: Raycast stops filtering and throttles the text. */
    listProps: { onSearchTextChange: setQuery, throttle: true, filtering: false } as const,
    keep: (...fields: (string | null | undefined)[]) => {
      if (words.length === 0) return true;
      const haystack = fields.join(" ").toLowerCase();
      return words.every((word) => haystack.includes(word));
    },
    results: searching ? (data?.rows ?? []) : [],
    total: searching ? data?.total : undefined,
  };
}

export function SearchSection({
  search,
  badge,
  pane,
  preview,
  sync,
  onChange,
}: {
  search: ReturnType<typeof useMailSearch>;
  badge: ReturnType<typeof useAccountBadge>;
  pane?: Pane;
  preview?: Preview;
  sync?: SyncNow;
  onChange?: () => void;
}) {
  if (!search.searching) return null;
  return (
    <List.Section title="All Mail" subtitle={search.total === undefined ? undefined : `${search.total} found`}>
      {search.error && (
        <List.Item
          title="Could not search all mail"
          subtitle={search.error.message}
          icon={Icon.ExclamationMark}
          actions={<RetryActions retry={search.revalidate} />}
        />
      )}
      {search.results.map((row) => (
        <MailRowItem
          key={searchRowId(row.thread_id)}
          id={searchRowId(row.thread_id)}
          row={row}
          badge={badge(row.account_id)}
          account={badge.tagOf(row.account_id)}
          pane={pane}
          preview={preview}
          sync={sync}
          onChange={onChange}
        />
      ))}
    </List.Section>
  );
}
