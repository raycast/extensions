import { Color, Icon, launchCommand, LaunchType, MenuBarExtra, open as openURL } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { inbox, open, sender } from "./gotemail";

/// How much unread mail waits, and the newest ten, in the menu bar.
export default function Command() {
  const { data, isLoading } = usePromise(() => inbox(true, 200));
  const unread = data ?? [];
  return (
    <MenuBarExtra
      icon={{ source: Icon.Envelope, tintColor: unread.length > 0 ? Color.Blue : undefined }}
      title={unread.length > 0 ? String(unread.length) : undefined}
      tooltip={unread.length === 1 ? "1 unread message" : `${unread.length} unread messages`}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={unread.length === 0 ? "No unread mail" : "Unread"}>
        {unread.slice(0, 10).map((message) => (
          <MenuBarExtra.Item
            key={message.id}
            title={message.subject || "(no subject)"}
            subtitle={sender(message)}
            onAction={() => open(message.id).catch(() => undefined)}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {unread.length > 10 && (
          <MenuBarExtra.Item
            title={`All ${unread.length} Unread…`}
            onAction={() => launchCommand({ name: "unread-mail", type: LaunchType.UserInitiated })}
          />
        )}
        <MenuBarExtra.Item title="Open GotEmail" onAction={() => openURL("/Applications/GotEmail.app")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
