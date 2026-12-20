import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRecentMail } from "./components/mail-list";
import { dateOf, senderOf, subjectOf } from "./lib/mail";
import { openInMailMate } from "./lib/mailmate";

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

export default function RecentMailMenuBar() {
  const { account } = getPreferenceValues<Preferences.RecentMailMenuBar>();
  const { messages, empty, noFolder, isLoading } = useRecentMail(account, 10);
  return (
    <MenuBarExtra icon={Icon.Envelope} tooltip="Recent Mail" isLoading={isLoading}>
      <MenuBarExtra.Section title={account?.trim() || "Recent Mail"}>
        {messages.length === 0 ? <MenuBarExtra.Item title={empty.title} tooltip={empty.description} /> : null}
        {messages.map(({ messageId, ...message }) => (
          <MenuBarExtra.Item
            key={message.path}
            title={shorten(subjectOf(message), 60)}
            subtitle={`${shorten(senderOf(message), 30)} · ${dateOf({ messageId, ...message })}`}
            tooltip={message.account}
            onAction={
              messageId
                ? () =>
                    openInMailMate(messageId).catch((e) => showFailureToast(e, { title: "Could not open the message" }))
                : undefined
            }
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Search Mail…" icon={Icon.MagnifyingGlass} onAction={launch("search-mail")} />
        <MenuBarExtra.Item title="Compose Mail…" icon={Icon.Pencil} onAction={launch("compose-mail")} />
        {noFolder ? (
          <MenuBarExtra.Item title="Open Extension Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
        ) : null}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
