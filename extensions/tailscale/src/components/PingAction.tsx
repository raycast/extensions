import { Action, ActionPanel, Detail, Icon, Keyboard, showToast, Toast, useNavigation } from "@raycast/api";
import { errorMessage } from "../lib/cli-errors";
import { pingPeer } from "../lib/tailscale";
import type { Device } from "../lib/types";

export default function PingAction({ device }: { device: Device }) {
  const { push } = useNavigation();
  const address = device.ipv4 ?? device.magicDNS;
  if (device.self || !address) return null;

  async function ping() {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Pinging ${device.name}` });
    try {
      const reply = await pingPeer(address);
      toast.style = Toast.Style.Success;
      toast.title = `Pong from ${device.name}`;
      toast.message = reply;
    } catch (error) {
      await toast.hide();
      push(<PingFailure device={device} message={errorMessage(error)} />);
    }
  }

  return (
    <Action title="Ping" icon={Icon.Waveform} shortcut={{ modifiers: ["cmd", "shift"], key: "p" }} onAction={ping} />
  );
}

function PingFailure({ device, message }: { device: Device; message: string }) {
  return (
    <Detail
      navigationTitle={`Ping ${device.name}`}
      markdown={`Couldn’t ping **${device.name}**.\n\n\`\`\`\n${message}\n\`\`\``}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Error" content={message} shortcut={Keyboard.Shortcut.Common.Copy} />
        </ActionPanel>
      }
    />
  );
}
