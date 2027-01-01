import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useMailList } from "./components/useMailList";
import { useState } from "react";
import { getRecords } from "./bridge/modes";
import type { RecordRow } from "./bridge/types";
import { AccountDropdown } from "./components/AccountDropdown";
import { useAccountBadge } from "./components/accountBadge";
import { useLiveRefresh } from "./components/live";
import { withCommandSession } from "./components/session";
import { MailLoadError, SearchSection, useMailSearch } from "./components/MailRow";
import { ReadAction } from "./components/ThreadDetail";
import { SyncAction, useSyncNow } from "./components/SyncAction";
import { arrival } from "./components/time";
import { useWebBase, web } from "./components/web";
import { keyFor } from "./components/keys";

const KIND_ICONS = {
  receipt: Icon.Receipt,
  order: Icon.Box,
  booking: Icon.Airplane,
  invoice: Icon.Document,
  statement: Icon.BankNote,
  ticket: Icon.Ticket,
  contract: Icon.Pencil,
  warranty: Icon.Shield,
  account: Icon.Person,
} satisfies Record<RecordRow["kind"], Icon>;

function Archive() {
  const [account, setAccount] = useState<string>();
  const { data, error, isLoading, revalidate } = useMailList(getRecords, [account]);
  const badge = useAccountBadge(account);
  useLiveRefresh(revalidate);
  const webBase = useWebBase();
  const search = useMailSearch(account);
  const sync = useSyncNow(() => {
    revalidate();
    if (search.searching) search.revalidate();
  });

  return (
    <List
      isLoading={isLoading || search.isLoading || sync.syncing}
      searchBarPlaceholder="Filter records and search all mail"
      searchBarAccessory={<AccountDropdown onChange={setAccount} />}
      actions={
        <ActionPanel>
          <SyncAction sync={sync} />
        </ActionPanel>
      }
      {...search.listProps}
    >
      {error && !data && <MailLoadError error={error} retry={revalidate} />}
      {data?.empty_state && !search.searching && (
        <List.EmptyView
          icon={Icon.Box}
          title={data.empty_state}
          actions={
            <ActionPanel>
              <SyncAction sync={sync} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Records" subtitle={data ? `${data.matching} of ${data.total}` : undefined}>
        {data?.records
          .filter((record) => search.keep(record.issuer, record.kind_label, record.detail_line, record.reference))
          .map((record) => (
            <List.Item
              key={record.id}
              icon={KIND_ICONS[record.kind]}
              title={record.issuer ?? record.kind_label}
              subtitle={record.detail_line ?? record.reference ?? undefined}
              accessories={[
                ...badge(record.account_id),
                { tag: record.kind_label },
                ...(record.date ? [arrival(record.date)] : []),
              ]}
              actions={
                <ActionPanel>
                  {record.thread_id && (
                    <ReadAction
                      title="Read Source Email"
                      threadId={record.thread_id}
                      webPath={web.thread("archive", record.thread_id)}
                    />
                  )}
                  {webBase && (
                    <Action.OpenInBrowser
                      title="Open in mxr"
                      url={`${webBase}${web.mode("archive")}`}
                      shortcut={keyFor("archive.open-email")}
                    />
                  )}
                  {record.reference && (
                    <Action.CopyToClipboard title="Copy Reference" icon={Icon.Clipboard} content={record.reference} />
                  )}
                  <ActionPanel.Section>
                    <SyncAction sync={sync} />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
      </List.Section>
      <SearchSection search={search} badge={badge} sync={sync} onChange={revalidate} />
    </List>
  );
}

export default withCommandSession(Archive);
