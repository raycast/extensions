import { Action, ActionPanel, List } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { withBird } from "./runtime/auth";
import { channels, parseChannel } from "./runtime/catalog";
import { SendForm } from "./runtime/compose";
import { channelIcons } from "./runtime/ui";

export function ChannelChooser({
  navigationTitle,
  launchContext,
}: {
  navigationTitle?: string;
  launchContext?: { channel?: unknown };
}) {
  const initialChannel = parseChannel(launchContext?.channel);
  if (initialChannel) return <SendForm key={initialChannel} channel={initialChannel} root />;
  return (
    <List navigationTitle={navigationTitle} searchBarPlaceholder="Choose a channel…">
      <List.Section title="Channels">
        {channels.map((channel) => (
          <List.Item
            key={channel.id}
            title={channel.title}
            icon={channelIcons[channel.id]}
            actions={
              <ActionPanel>
                <Action.Push
                  title={`Send ${channel.title}`}
                  icon={channelIcons[channel.id]}
                  target={<SendForm channel={channel.id} />}
                />
                <Action.CreateQuicklink
                  title="Create Quicklink"
                  quicklink={{
                    name: `Send ${channel.title}`,
                    link: createDeeplink({
                      command: "send-message",
                      context: { channel: channel.id },
                    }),
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default withBird(ChannelChooser);
