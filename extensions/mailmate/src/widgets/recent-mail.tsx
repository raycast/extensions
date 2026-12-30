import { Action, ActionPanel, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { OpenAction, useRecentMail } from "../components/mail-list";
import { dateOf, senderOf, subjectOf } from "../lib/mail";

/** The newest messages of the inboxes. MailMate does not save which messages are read, so all are shown. */
export default function RecentMail() {
  const { account } = getPreferenceValues<Preferences.Widgets.RecentMail>();
  const { messages, empty, isLoading, reload } = useRecentMail(account, 12);
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Search Mail"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "search-mail", type: LaunchType.UserInitiated })}
          />
          <Action title="Update" icon={Icon.ArrowClockwise} onAction={reload} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...empty} />
      {messages.map((message) => (
        <Widget.List.Item
          key={message.path}
          id={message.path}
          title={subjectOf(message)}
          subtitle={senderOf(message)}
          icon={Icon.Envelope}
          accessories={[{ text: dateOf(message) }]}
          actions={
            <ActionPanel>
              <OpenAction message={message} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
