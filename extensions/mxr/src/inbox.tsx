import { ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { PAGE_SIZE, getInbox, searchMail } from "./bridge/mail";
import { AccountDropdown } from "./components/AccountDropdown";
import { useAccountBadge } from "./components/accountBadge";
import { useLiveRefresh } from "./components/live";
import { withCommandSession } from "./components/session";
import { MailLoadError, MailRowItem } from "./components/MailRow";
import { usePane, usePreview } from "./components/pane";
import { SyncAction, useSyncNow } from "./components/SyncAction";
import { web } from "./components/web";

function Inbox() {
  const [account, setAccount] = useState<string>();
  const [query, setQuery] = useState("");
  const q = query.trim();

  const { data, error, isLoading, pagination, revalidate } = usePromise(
    (text: string, scope: string | undefined) =>
      async ({ cursor }: { page: number; cursor?: number }) => {
        const offset = cursor ?? 0;
        const result = text ? await searchMail(text, scope, offset) : await getInbox(scope, offset);
        return {
          data: result.rows.map((row) => ({ row, text, scope })),
          hasMore: result.nextOffset !== undefined,
          cursor: result.nextOffset,
        };
      },
    [q, account],
  );
  const matches = (data ?? []).filter(({ text, scope }) => text === q && scope === account);
  const rows = [...new Map(matches.map(({ row }) => [row.thread_id, row])).values()];
  const badge = useAccountBadge(account);
  useLiveRefresh(revalidate, matches.length <= PAGE_SIZE);
  const pane = usePane("inbox");
  const preview = usePreview(pane.showing ? pane.selected : undefined);
  const sync = useSyncNow(() => {
    revalidate();
    preview.revalidate();
  });

  return (
    <List
      isLoading={isLoading || sync.syncing}
      isShowingDetail={pane.showing && rows.length > 0}
      onSelectionChange={pane.select}
      pagination={pagination}
      onSearchTextChange={setQuery}
      throttle
      filtering={false}
      searchBarPlaceholder="Search mail: from:ada is:unread has:attachment…"
      searchBarAccessory={<AccountDropdown onChange={setAccount} />}
      actions={
        <ActionPanel>
          <SyncAction sync={sync} />
        </ActionPanel>
      }
    >
      {error && !isLoading && rows.length === 0 && <MailLoadError error={error} retry={revalidate} />}
      {!error && !isLoading && rows.length === 0 && (
        <List.EmptyView
          icon={q ? Icon.MagnifyingGlass : Icon.Tray}
          title={q ? "No mail matches" : "Inbox is empty"}
          description={q ? "mxr searched every message in this account scope." : undefined}
          actions={
            <ActionPanel>
              <SyncAction sync={sync} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title={q ? "Search Results" : "Inbox"}>
        {rows.map((row) => (
          <MailRowItem
            key={row.thread_id}
            row={row}
            badge={badge(row.account_id)}
            account={badge.tagOf(row.account_id)}
            pane={pane}
            preview={preview}
            sync={sync}
            webPath={q ? web.search(row.thread_id) : web.inbox(row.thread_id)}
            onChange={revalidate}
          />
        ))}
      </List.Section>
    </List>
  );
}

export default withCommandSession(Inbox);
