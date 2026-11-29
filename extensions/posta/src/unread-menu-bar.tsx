import { getPreferenceValues, Icon, Keyboard, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { showFailureToast, useSQL } from "@raycast/utils";
import { databaseExists, DB_PATH, decodeEntities, MessageRow, messageCountQuery, messagesQuery } from "./lib/db";
import { openMessage, openPostaApp } from "./lib/posta";

const SHOWN = 10;

export default function Command() {
  const hasDatabase = databaseExists();
  const { includeHiddenAccounts } = getPreferenceValues<Preferences>();
  const filter = { unreadInboxOnly: true, includeHiddenAccounts };
  const count = useSQL<{ count: number }>(DB_PATH, messageCountQuery(filter), {
    execute: hasDatabase,
  });
  const latest = useSQL<MessageRow>(DB_PATH, messagesQuery({ ...filter, limit: SHOWN }), {
    execute: hasDatabase,
  });

  const unread = count.data?.[0]?.count ?? 0;
  const error = count.error ?? latest.error;

  return (
    <MenuBarExtra
      icon={Icon.Envelope}
      title={unread > 0 ? String(unread) : undefined}
      tooltip={unread === 1 ? "1 unread conversation in Posta" : `${unread} unread conversations in Posta`}
      isLoading={count.isLoading || latest.isLoading}
    >
      {!hasDatabase ? <MenuBarExtra.Item title="Posta's mail cache was not found" /> : null}
      {error ? <MenuBarExtra.Item title="Could not read Posta's mail" tooltip={error.message} /> : null}
      {hasDatabase && !error && unread === 0 && !count.isLoading ? <MenuBarExtra.Item title="No unread mail" /> : null}
      <MenuBarExtra.Section>
        {(latest.data ?? []).map((message) => (
          <MenuBarExtra.Item
            key={message.id}
            title={truncate(message.subject.trim() || "(no subject)", 50)}
            subtitle={truncate(message.senderName?.trim() || message.senderEmail, 30)}
            tooltip={truncate(decodeEntities(message.snippet), 200)}
            onAction={() => openMessage(message.id)}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {unread > SHOWN ? (
          <MenuBarExtra.Item
            title="Show All Unread Mail"
            onAction={async () => {
              try {
                await launchCommand({ name: "unread-mail", type: LaunchType.UserInitiated });
              } catch (error) {
                // launchCommand throws when the Unread Mail command is disabled.
                await showFailureToast(error, { title: "Could not open Unread Mail" });
              }
            }}
          />
        ) : null}
        <MenuBarExtra.Item title="Open Posta" shortcut={Keyboard.Shortcut.Common.Open} onAction={openPostaApp} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
