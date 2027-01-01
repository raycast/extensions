import { Action, ActionPanel, Clipboard, Color, Detail, Icon, Keyboard, List, showHUD } from "@raycast/api";
import { api } from "../lib/api";
import { confirm, showError, withToast } from "../lib/feedback";
import { serverColor, serverStatus, toNumber, usageOf } from "../lib/format";
import { useScoped } from "../lib/hooks";
import { openSsh, sshCommand } from "../lib/ssh";
import type { Server, Service, SudoUser } from "../lib/types";
import { ListEmpty } from "./list-empty";

const usageColor = (percent: number) => (percent >= 90 ? Color.Red : percent >= 75 ? Color.Orange : Color.Green);

function bar(percent: number): string {
  const filled = Math.min(20, Math.max(0, Math.round(percent / 5)));
  return "█".repeat(filled) + "░".repeat(20 - filled);
}

export function ServerHealth({ server }: { server: Server }) {
  const { data, isLoading, revalidate } = useScoped(`monitoring:${server.uuid}`, () => api.monitoring(server.uuid));
  const usage = usageOf(data);
  const rows = [
    ["CPU", usage.cpu],
    ["Memory", usage.memory],
    ["Disk", usage.disk],
  ] as const;
  const known = rows.filter((row): row is readonly [(typeof row)[0], number] => row[1] !== undefined);
  const chart = known.map(([name, value]) => `${name.padEnd(7)}${bar(value)} ${Math.round(value)}%`).join("\n");
  const markdown = isLoading && !data ? "" : chart ? `\`\`\`\n${chart}\n\`\`\`` : "_No monitoring data yet._";
  const load = toNumber(data?.cpu?.average_15_minutes);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Health: ${server.name}`}
      markdown={`# ${server.name}\n\n${markdown}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={serverStatus(server)} color={serverColor(server)} />
          </Detail.Metadata.TagList>
          {known.map(([name, value]) => (
            <Detail.Metadata.Label
              key={name}
              title={name}
              text={{
                value: `${Math.round(value)}%${name === "Disk" && usage.diskText ? ` (${usage.diskText})` : ""}`,
                color: usageColor(value),
              }}
            />
          ))}
          {load !== undefined && <Detail.Metadata.Label title="Load, 15 Minutes" text={String(load)} />}
          {data?.cpu?.uptime && (
            <Detail.Metadata.Label title="Uptime" text={String(data.cpu.uptime).replace(/^up /, "")} />
          )}
          <Detail.Metadata.Separator />
          {server.ubuntu_version && <Detail.Metadata.Label title="Ubuntu" text={server.ubuntu_version} />}
          {server.php_version && <Detail.Metadata.Label title="PHP" text={server.php_version} />}
          {data?.recorded_at && (
            <Detail.Metadata.Label title="Measured" text={new Date(data.recorded_at).toLocaleString()} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in xCloud" url={server.dashboard_url} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}

const serviceColor = (status: string) =>
  status === "active" ? Color.Green : status === "failed" ? Color.Red : Color.SecondaryText;

export function Services({ server }: { server: Server }) {
  const { data, isLoading, error, revalidate } = useScoped(`services:${server.uuid}`, () => api.services(server.uuid));

  const restart = async (service: Service) => {
    const message = `Sites on ${server.name} that use it may pause for a few seconds.`;
    if (!(await confirm(`Restart ${service.label}?`, message, "Restart"))) return;
    await withToast(
      { loading: `Restarting ${service.label}…`, failure: `Could not restart ${service.label}` },
      async () => {
        // Only PHP runs in several versions, so only PHP needs one named
        const version = service.name === "php" ? (service.version ?? undefined) : undefined;
        await api.restartService(server.uuid, service.name, version);
        return { title: `Restarted ${service.label}`, message: server.name };
      },
    );
    revalidate();
  };

  return (
    <List isLoading={isLoading} navigationTitle={`Services: ${server.name}`} searchBarPlaceholder="Filter services">
      <ListEmpty error={error} isLoading={isLoading} title="No Services Found" icon={Icon.Cog} />
      {data?.map((service) => (
        <List.Item
          key={`${service.name}:${service.version ?? ""}`}
          icon={{ source: Icon.CircleFilled, tintColor: serviceColor(service.status) }}
          title={service.label}
          subtitle={service.version ?? undefined}
          accessories={[{ tag: { value: service.status, color: serviceColor(service.status) } }]}
          actions={
            <ActionPanel>
              {service.can_restart && (
                <Action
                  title={`Restart ${service.label}`}
                  icon={Icon.RotateClockwise}
                  onAction={() => restart(service)}
                />
              )}
              <Action.OpenInBrowser title="Open in xCloud" url={server.dashboard_url} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

type SshUsersProps = { server: Server; address: string; users: SudoUser[] };

export function SshUsers({ server, address, users }: SshUsersProps) {
  const connect = async (user: string) => {
    try {
      await openSsh(user, address);
    } catch (error) {
      await showError("Could not connect via SSH", error);
    }
  };

  const copyCommand = async (user: string) => {
    try {
      await Clipboard.copy(sshCommand(user, address));
      await showHUD("Copied SSH command");
    } catch (error) {
      await showError("Could not copy the SSH command", error);
    }
  };

  return (
    <List navigationTitle={`SSH: ${server.name}`} searchBarPlaceholder="Choose a sudo user">
      {users.map((user) => (
        <List.Item
          key={user.uuid}
          icon={Icon.Person}
          title={user.username}
          subtitle={address}
          accessories={user.is_temporary ? [{ tag: "Temporary" }] : []}
          actions={
            <ActionPanel>
              <Action title="Connect via SSH" icon={Icon.Terminal} onAction={() => connect(user.username)} />
              <Action title="Copy SSH Command" icon={Icon.Clipboard} onAction={() => copyCommand(user.username)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
