import { useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  Keyboard,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import {
  PortProcess,
  RuntimeInfo,
  formatBytes,
  killProcessByPid,
  listActivePorts,
  listInstalledRuntimes,
  isServBayInstalled,
} from "./lib/servbay";
import { ServBayNotInstalledView } from "./components/NotInstalledView";
import { uninstallPackageViaMcp, updateAllPackagesViaMcp } from "./lib/mcp";

const RUNTIME_PKG_SLUG: Record<string, string> = {
  PHP: "php",
  "Node.js": "node",
  Bun: "bun",
  Go: "go",
  Composer: "composer",
};

const COMMON_DEV_PORTS = new Set([
  80, 443, 3000, 3001, 3306, 4000, 4321, 5000, 5173, 5174, 5432, 6379, 8000,
  8080, 8787, 9000, 11211,
]);

async function loadRuntimesAndPorts(): Promise<{
  runtimes: RuntimeInfo[];
  ports: PortProcess[];
}> {
  const [runtimes, ports] = await Promise.all([
    listInstalledRuntimes(),
    listActivePorts(),
  ]);
  return { runtimes, ports };
}

function ServBayRuntimesAndPortsCommandContent() {
  const [filter, setFilter] = useState<string>("all");
  const {
    data,
    isLoading,
    error,
    revalidate: refresh,
  } = usePromise(loadRuntimesAndPorts, [], {
    onError: (err) => {
      void showFailureToast(err, {
        title: "Failed to inspect runtimes and ports",
      });
    },
  });
  const runtimes = data?.runtimes ?? [];
  const ports = data?.ports ?? [];

  const handleUpdateAll = async () => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Connecting to ServBay MCP...",
    });
    try {
      const summary = await updateAllPackagesViaMcp((pkgName) => {
        toast.title = `Checking ${pkgName}...`;
      });
      if (summary.failed.length > 0) {
        toast.style = Toast.Style.Failure;
        toast.title =
          summary.updated.length > 0
            ? `Updated ${summary.updated.length} package(s), ${summary.failed.length} failed`
            : `Failed to update ${summary.failed.length} package(s)`;
        toast.message = `Failed: ${summary.failed.join(", ")}`;
        await refresh();
        return;
      }
      toast.style = Toast.Style.Success;
      if (summary.updated.length > 0) {
        toast.title = `Updated ${summary.updated.length} package(s)`;
        toast.message = summary.updated
          .map((u) => `${u.name} -> ${u.newVersion}`)
          .join(", ");
      } else {
        toast.title = "All ServBay packages are up-to-date";
        toast.message = `Checked ${summary.unchangedCount} installed packages`;
      }
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Package update failed";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const handleKillPort = async (proc: PortProcess) => {
    const confirmed = await confirmAlert({
      title: `Terminate ${proc.command} (PID ${proc.pid}) on port ${proc.port}?`,
      message: "Sends SIGTERM to stop the listening process.",
      primaryAction: {
        title: "Kill Process",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      await killProcessByPid(proc.pid);
      await showToast({
        style: Toast.Style.Success,
        title: `Sent SIGTERM to ${proc.command} (:${proc.port})`,
      });
      setTimeout(refresh, 500);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to terminate process",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const devPorts = ports.filter((p) => COMMON_DEV_PORTS.has(p.port));
  const otherPorts = ports.filter((p) => !COMMON_DEV_PORTS.has(p.port));

  const renderPort = (proc: PortProcess) => (
    <List.Item
      key={`${proc.pid}-${proc.port}-${proc.address}`}
      icon={{
        source: Icon.Network,
        tintColor: COMMON_DEV_PORTS.has(proc.port)
          ? Color.Green
          : Color.SecondaryText,
      }}
      title={`:${proc.port}  ${proc.command}`}
      subtitle={proc.address}
      keywords={[String(proc.port), proc.command, String(proc.pid)]}
      accessories={[
        { text: `PID ${proc.pid}` },
        ...(proc.rssBytes > 0
          ? [
              {
                tag: {
                  value: formatBytes(proc.rssBytes),
                  color: Color.Magenta,
                },
              },
            ]
          : []),
      ]}
      actions={
        <ActionPanel>
          <Action
            title="Kill Process (SIGTERM)"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            onAction={() => handleKillPort(proc)}
          />
          <Action.CopyToClipboard
            title="Copy Port Number"
            content={String(proc.port)}
          />
          <Action.CopyToClipboard
            title="Copy PID"
            content={String(proc.pid)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action
            title="Refresh"
            icon={Icon.RotateClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search CLI runtimes or port numbers (e.g. 3000, 5173, php)..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="View Filter"
          value={filter}
          onChange={setFilter}
        >
          <List.Dropdown.Item title="Runtimes & Ports" value="all" />
          <List.Dropdown.Item
            title="Installed Runtimes Only"
            value="runtimes"
          />
          <List.Dropdown.Item title="Listening Ports Only" value="ports" />
        </List.Dropdown>
      }
    >
      {error && !data && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Inspect Runtimes and Ports"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.RotateClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      )}
      {(filter === "all" || filter === "runtimes") && (
        <List.Section
          title="Installed ServBay Runtimes"
          subtitle={`${runtimes.length} tools`}
        >
          {runtimes.map((rt) => (
            <List.Item
              key={rt.id}
              icon={{ source: Icon.CodeBlock, tintColor: Color.Blue }}
              title={rt.name}
              subtitle={rt.binaryPath}
              keywords={[rt.name, rt.version]}
              accessories={[
                { tag: { value: `v${rt.version}`, color: Color.Green } },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Update All Packages (ServBay MCP)"
                    icon={Icon.Download}
                    onAction={handleUpdateAll}
                  />
                  <Action.CopyToClipboard
                    title="Copy Version"
                    content={rt.version}
                  />
                  <Action.CopyToClipboard
                    title="Copy Binary Path"
                    content={rt.binaryPath}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.RotateClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={refresh}
                  />
                  <Action
                    title="Uninstall Runtime Package"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      const slug = RUNTIME_PKG_SLUG[rt.name];
                      if (!slug) return;
                      const ok = await confirmAlert({
                        title: `Uninstall ${rt.name} (${rt.version})?`,
                        message:
                          "Removes this runtime package and its PATH entries via ServBay MCP.",
                        primaryAction: {
                          title: "Uninstall Package",
                          style: Alert.ActionStyle.Destructive,
                        },
                      });
                      if (!ok) return;
                      const toast = await showToast({
                        style: Toast.Style.Animated,
                        title: `Uninstalling ${rt.name}...`,
                      });
                      try {
                        await uninstallPackageViaMcp(slug);
                        toast.style = Toast.Style.Success;
                        toast.title = `Uninstalled ${rt.name}`;
                        await refresh();
                      } catch (err) {
                        toast.style = Toast.Style.Failure;
                        toast.title = `Failed to uninstall ${rt.name}`;
                        toast.message =
                          err instanceof Error ? err.message : String(err);
                      }
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {(filter === "all" || filter === "ports") && (
        <>
          <List.Section
            title="Active Dev & Database Ports"
            subtitle={`${devPorts.length} listening`}
          >
            {devPorts.map(renderPort)}
          </List.Section>
          <List.Section
            title="Other Listening TCP Ports"
            subtitle={`${otherPorts.length} listening`}
          >
            {otherPorts.map(renderPort)}
          </List.Section>
        </>
      )}
    </List>
  );
}

export default function ServBayRuntimesAndPortsCommand() {
  if (!isServBayInstalled()) return <ServBayNotInstalledView />;
  return <ServBayRuntimesAndPortsCommandContent />;
}
