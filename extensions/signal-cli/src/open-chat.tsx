import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getRecipients } from "./api";
import { BridgeErrorView } from "./components/BridgeErrorView";
import { ComposeForm } from "./components/ComposeForm";
import { ChatsView } from "./components/ChatsView";
import { conversationIcon } from "./lib/format";
import { openInSignalDesktop } from "./lib/signal-desktop";

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(getRecipients, [], { keepPreviousData: true });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search contacts and groups">
      {error ? (
        <BridgeErrorView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Person}
          title="No contacts yet"
          description="Contacts sync from your phone shortly after linking. Try Manage Account → Refresh Contacts."
        />
      )}
      {(data ?? []).map((r) => (
        <List.Item
          key={r.id}
          icon={conversationIcon(r)}
          title={r.name}
          subtitle={r.type === "group" ? "Group" : (r.number ?? r.username ?? undefined)}
          keywords={[r.number ?? "", r.username ?? ""].filter(Boolean)}
          accessories={
            r.type === "direct" && !r.number
              ? [
                  {
                    icon: Icon.Info,
                    tooltip: "No phone number known: Signal Desktop will only be brought to the front",
                  },
                ]
              : r.type === "group"
                ? [{ icon: Icon.Info, tooltip: "Signal Desktop can't link directly to groups" }]
                : []
          }
          actions={
            <ActionPanel>
              <Action title="Open in Signal Desktop" icon={Icon.AppWindow} onAction={() => openInSignalDesktop(r)} />
              <Action.Push
                title="Send Message"
                icon={Icon.Envelope}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<ComposeForm conversation={{ id: r.id, name: r.name }} popOnSent />}
              />
              <Action.Push
                title="Open Chat Here"
                icon={Icon.SpeechBubble}
                shortcut={{ modifiers: ["cmd"], key: "m" }}
                target={
                  <ChatsView
                    seed={{ id: r.id, name: r.name, type: r.type, number: r.number }}
                    navigationTitle={r.name}
                  />
                }
              />
              {r.number && <Action.CopyToClipboard title="Copy Number" content={r.number} />}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
