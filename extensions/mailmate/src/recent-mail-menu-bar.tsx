import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useRecentMail } from "./components/mail-list";
import { dateOf, senderOf, subjectOf, uniqueTitles } from "./lib/mail";
import { openInMailMate } from "./lib/mailmate";

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
/** Menu bar commands cannot show toasts, so errors go to a HUD. */
const hudOnError = (title: string, run: () => Promise<unknown>) => () =>
  run().catch((error) => showHUD(`${title}: ${error instanceof Error ? error.message : String(error)}`));
const launch = (name: string) =>
  hudOnError("Could not open the command", () => launchCommand({ name, type: LaunchType.UserInitiated }));

export default function RecentMailMenuBar() {
  const { account } = getPreferenceValues<Preferences.RecentMailMenuBar>();
  const { messages, empty, noFolder, isLoading } = useRecentMail(account, 10);
  // Items with the same title open the wrong message, so a repeated subject gets a number.
  const titles = uniqueTitles(messages.map((message) => shorten(subjectOf(message), 60)));
  return (
    <MenuBarExtra icon={Icon.Envelope} tooltip="Recent Mail" isLoading={isLoading}>
      <MenuBarExtra.Section title={account?.trim() || "Recent Mail"}>
        {messages.length === 0 ? <MenuBarExtra.Item title={empty.title} tooltip={empty.description} /> : null}
        {messages.map(({ messageId, ...message }, i) => (
          <MenuBarExtra.Item
            key={message.path}
            title={titles[i]}
            subtitle={`${shorten(senderOf(message), 30)} · ${dateOf({ messageId, ...message })}`}
            tooltip={message.account}
            onAction={messageId ? hudOnError("Could not open the message", () => openInMailMate(messageId)) : undefined}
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
