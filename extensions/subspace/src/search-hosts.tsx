import { Action, ActionPanel, Icon, Keyboard, List, showHUD, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { hostIcon } from "./lib/icons";
import {
  connectHost,
  editHost,
  listHosts,
  openSubspaceApp,
  reportError,
  SubspaceError,
  wakeHost,
} from "./lib/subspace";
import { Host } from "./lib/types";

function groupHosts(hosts: Host[]): { title: string; hosts: Host[] }[] {
  const ungrouped = hosts.filter((host) => host.group === "");
  const groups = [...new Set(hosts.map((host) => host.group).filter((group) => group !== ""))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }),
  );
  const sections = ungrouped.length > 0 ? [{ title: "Hosts", hosts: ungrouped }] : [];
  for (const group of groups) sections.push({ title: group, hosts: hosts.filter((host) => host.group === group) });
  return sections;
}

// Run the work while the window is open, then let showHUD close it.
async function run(title: string, work: () => Promise<void>, done: string): Promise<void> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await work();
    await toast.hide();
    await showHUD(done);
  } catch (error) {
    await toast.hide();
    await reportError(`${title} failed`, error);
  }
}

function HostItem({ host }: { host: Host }) {
  const name = host.name || host.address;
  const accessories: List.Item.Accessory[] = [{ tag: host.protocol.toUpperCase() }];
  if (host.viewOnly) accessories.unshift({ icon: Icon.Eye, tooltip: "View only" });
  return (
    <List.Item
      title={name}
      subtitle={host.name ? host.address : undefined}
      icon={hostIcon(host.icon)}
      keywords={[host.address, host.group, host.protocol]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action
            title="Connect"
            icon={Icon.Link}
            onAction={() => run(`Connecting to ${name}`, () => connectHost(host.id), `Opening ${name} in Subspace`)}
          />
          {!host.viewOnly && (
            <Action
              title="Connect View Only"
              icon={Icon.Eye}
              shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
              onAction={() =>
                run(`Connecting to ${name}`, () => connectHost(host.id, true), `Opening ${name} view only`)
              }
            />
          )}
          {host.canWake && (
            <Action
              title="Wake Host"
              icon={Icon.Power}
              shortcut={{ modifiers: ["cmd", "shift"], key: "w" }}
              onAction={() => run(`Waking ${name}`, () => wakeHost(host.id), `Wake packet sent to ${name}`)}
            />
          )}
          <Action
            title="Edit in Subspace"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            onAction={() => run(`Opening ${name}`, () => editHost(host.id), `Editing ${name} in Subspace`)}
          />
          <Action.CreateQuicklink
            title="Create Quicklink"
            icon={Icon.Link}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            quicklink={{ name: `Connect to ${name}`, link: `subspace://connect?id=${encodeURIComponent(host.id)}` }}
          />
          <Action.CopyToClipboard
            title="Copy Address"
            content={host.port ? `${host.address}:${host.port}` : host.address}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}

export default function SearchHosts() {
  const { data, isLoading, error, revalidate } = useCachedPromise(listHosts, [], { keepPreviousData: true });

  if (error) {
    const hint = error instanceof SubspaceError ? error.hint : undefined;
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={error.message}
          description={hint}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action
                title="Open Subspace"
                icon={Icon.AppWindow}
                onAction={() => openSubspaceApp().catch((e) => reportError("Could not open Subspace", e))}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const hosts = data ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search hosts by name, address or group">
      {!isLoading && hosts.length === 0 && (
        <List.EmptyView
          icon={Icon.Desktop}
          title="No Saved Hosts"
          description="Add a host in Subspace or with the Add Host command."
        />
      )}
      {groupHosts(hosts).map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.hosts.map((host) => (
            <HostItem key={host.id} host={host} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
