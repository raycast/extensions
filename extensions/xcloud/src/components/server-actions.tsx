import { Action, ActionPanel, Icon, Keyboard, Toast, useNavigation } from "@raycast/api";
import { api } from "../lib/api";
import { confirm, showError, withToast } from "../lib/feedback";
import { poll } from "../lib/poll";
import { openSsh, ping, serverAddress } from "../lib/ssh";
import type { Server } from "../lib/types";
import { ServerHealth, Services, SshUsers } from "./server-views";
import { SiteList } from "./site-list";

async function pingServer(server: Server) {
  await withToast({ loading: `Pinging ${server.name}…`, failure: "Could not ping the server" }, async () => {
    const { received, sent, averageMs } = await ping(serverAddress(server));
    if (received === 0) {
      return { title: "No answer", message: "The server may block ping", style: Toast.Style.Failure };
    }
    const average = averageMs === undefined ? "" : `, ${Math.round(averageMs)} ms on average`;
    return { title: `${received} of ${sent} answered${average}`, message: server.name };
  });
}

async function reboot(server: Server) {
  const sites = server.total_site ?? 0;
  const impact = sites ? `Its ${sites} ${sites === 1 ? "site goes" : "sites go"} offline` : "It goes offline";
  if (!(await confirm(`Reboot ${server.name}?`, `${impact} until the server is back.`, "Reboot", true))) return;
  await withToast({ loading: `Rebooting ${server.name}…`, failure: "Could not reboot the server" }, async () => {
    const { uuid } = await api.reboot(server.uuid);
    const result = await poll(
      () => api.rebootStatus(server.uuid, uuid),
      (operation) => operation.is_terminal,
      { intervalMs: 10_000 },
    );
    if (!result) return { title: "Reboot is still running", message: server.name };
    if (result.reboot_verified) return { title: "Server is back online", message: server.name };
    if (result.status === "failed") throw new Error("Check the server in xCloud");
    return { title: "Reboot not confirmed", message: "Check the server in xCloud", style: Toast.Style.Failure };
  });
}

export function ServerActions({ server, onRefresh }: { server: Server; onRefresh: () => void }) {
  const { push } = useNavigation();
  const address = server.ip_address || server.ipv6_address;

  const connect = async () => {
    try {
      const users = (await api.sudoUsers(server.uuid)).filter((user) => user.status !== "deleting");
      if (users.length === 0) throw new Error("Add a sudo user to this server in xCloud first");
      const sshAddress = serverAddress(server);
      if (users.length === 1) await openSsh(users[0].username, sshAddress);
      else push(<SshUsers server={server} address={sshAddress} users={users} />);
    } catch (error) {
      await showError("Could not connect via SSH", error);
    }
  };

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push title="View Sites" icon={Icon.Globe} target={<SiteList server={server} />} />
        <Action.OpenInBrowser title="Open in xCloud" icon={Icon.Cloud} url={server.dashboard_url} />
      </ActionPanel.Section>
      <ActionPanel.Section title="Manage">
        <Action.Push
          title="View Health"
          icon={Icon.Heartbeat}
          shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
          target={<ServerHealth server={server} />}
        />
        <Action.Push
          title="Manage Services"
          icon={Icon.Cog}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          target={<Services server={server} />}
        />
        <Action
          title="Reboot Server"
          icon={Icon.RotateClockwise}
          style={Action.Style.Destructive}
          onAction={() => reboot(server)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Connect">
        <Action
          title="Connect via SSH"
          icon={Icon.Terminal}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={connect}
        />
        <Action title="Ping Server" icon={Icon.Network} onAction={() => pingServer(server)} />
        {address && (
          <Action.CopyToClipboard title="Copy IP Address" content={address} shortcut={Keyboard.Shortcut.Common.Copy} />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
