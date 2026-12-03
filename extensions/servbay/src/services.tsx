import { useCallback, useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  List,
  Toast,
  confirmAlert,
  Alert,
  showToast,
  Keyboard,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import * as path from "node:path";
import {
  ServBayService,
  controlService,
  formatBytes,
  listServBayServices,
  readServiceLogTail,
  startDatabaseStack,
  stopAllServices,
  stopDatabaseStack,
  isServBayInstalled,
} from "./lib/servbay";
import { ServBayNotInstalledView } from "./components/NotInstalledView";
import { uninstallPackageViaMcp } from "./lib/mcp";

function ServiceLogsView({ service }: { service: ServBayService }) {
  const [selectedLog, setSelectedLog] = useState<string>(
    service.logPaths[0] ?? "",
  );
  const [content, setContent] = useState<string>("");

  const reload = useCallback(() => {
    if (!selectedLog) {
      setContent("No log files found on disk for this service yet.");
      return;
    }
    setContent(readServiceLogTail(selectedLog, 140));
  }, [selectedLog]);

  useEffect(() => {
    reload();
  }, [reload]);

  const markdown = selectedLog
    ? `### ${service.displayName} (${path.basename(selectedLog)})\n\`${selectedLog}\`\n\n\`\`\`text\n${content}\n\`\`\``
    : `### ${service.displayName}\nNo log files exist yet for this service.`;

  return (
    <Detail
      navigationTitle={`${service.displayName} Logs`}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Refresh Logs"
            icon={Icon.RotateClockwise}
            onAction={reload}
          />
          {selectedLog && (
            <Action.Open title="Open Log File" target={selectedLog} />
          )}
          {content && (
            <Action.CopyToClipboard
              title="Copy Log Output"
              content={content}
              shortcut={{ modifiers: ["cmd"], key: "c" }}
            />
          )}
          {service.logPaths.length > 1 && (
            <ActionPanel.Section title="Switch Log File">
              {service.logPaths.map((lp) => (
                <Action
                  key={lp}
                  title={`Show ${path.basename(lp)}`}
                  icon={Icon.Document}
                  onAction={() => setSelectedLog(lp)}
                />
              ))}
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}

function ServBayServicesCommandContent() {
  const {
    data,
    isLoading,
    error,
    revalidate: refresh,
  } = usePromise(listServBayServices, [], {
    onError: (err) => {
      void showFailureToast(err, { title: "Failed to read ServBay status" });
    },
  });
  const services = data ?? [];

  const runAction = async (
    action: "start" | "stop" | "restart" | "reload",
    svc: ServBayService,
  ) => {
    const verb = action.charAt(0).toUpperCase() + action.slice(1);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `${verb}ing ${svc.displayName}...`,
    });
    try {
      await controlService(action, svc.service, svc.ctlVersion);
      toast.style = Toast.Style.Success;
      toast.title = `${svc.displayName} (${action}ed)`;
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = `Failed to ${action} ${svc.displayName}`;
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const handleStartDbStack = async () => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Starting database stack...",
    });
    try {
      await startDatabaseStack(services);
      toast.style = Toast.Style.Success;
      toast.title = "Database stack is running";
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to start database stack";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const handleStopAll = async () => {
    const confirmed = await confirmAlert({
      title: "Stop all ServBay services?",
      message: "Active database and web connections will be closed.",
      primaryAction: {
        title: "Stop All",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Stopping all ServBay services...",
    });
    try {
      await stopAllServices();
      toast.style = Toast.Style.Success;
      toast.title = "All ServBay services stopped";
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to stop services";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const handleStopDbStack = async () => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Stopping database stack...",
    });
    try {
      const stoppedNames = await stopDatabaseStack(services);
      toast.style = Toast.Style.Success;
      toast.title =
        stoppedNames.length > 0
          ? `Stopped ${stoppedNames.join(", ")}`
          : "All databases were already stopped";
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to stop database stack";
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const handleUninstallService = async (svc: ServBayService) => {
    const confirmed = await confirmAlert({
      title: `Uninstall ${svc.displayName}?`,
      message:
        "Removes the package binaries and PATH entries via ServBay MCP. Database data directories are kept on disk.",
      primaryAction: {
        title: "Uninstall Package",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Uninstalling ${svc.displayName}...`,
    });
    try {
      if (svc.running) {
        await controlService("stop", svc.service, svc.ctlVersion);
      }
      await uninstallPackageViaMcp(svc.service);
      toast.style = Toast.Style.Success;
      toast.title = `Uninstalled ${svc.displayName}`;
      await refresh();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = `Failed to uninstall ${svc.displayName}`;
      toast.message = err instanceof Error ? err.message : String(err);
    }
  };

  const running = services.filter((s) => s.running);
  const stopped = services.filter((s) => !s.running);
  const totalRss = running.reduce((acc, s) => acc + s.rssBytes, 0);

  const renderItem = (svc: ServBayService) => {
    const accessories: List.Item.Accessory[] = [];
    if (svc.ports.length > 0) {
      accessories.push({
        tag: {
          value: svc.ports.map((p) => `:${p}`).join(", "),
          color: Color.Blue,
        },
        tooltip: "Listening TCP Port",
      });
    } else if (svc.defaultPort) {
      accessories.push({
        text: `:${svc.defaultPort}`,
        tooltip: "Default Port",
      });
    }

    if (svc.running && svc.pid) {
      accessories.push({
        text: `PID ${svc.pid}`,
        tooltip: "Master Process ID",
      });
      if (svc.rssBytes > 0) {
        accessories.push({
          tag: { value: formatBytes(svc.rssBytes), color: Color.Magenta },
          tooltip: "Process Tree Resident Memory (RSS)",
        });
      }
    }

    accessories.push({
      tag: {
        value: svc.running ? "Running" : "Stopped",
        color: svc.running ? Color.Green : Color.SecondaryText,
      },
    });

    return (
      <List.Item
        key={svc.id}
        icon={{
          source: svc.running ? Icon.CheckCircle : Icon.Circle,
          tintColor: svc.running ? Color.Green : Color.SecondaryText,
        }}
        title={svc.displayName}
        subtitle={`v${svc.installedVersion}`}
        keywords={[
          svc.service,
          svc.category,
          svc.running ? "running" : "stopped",
        ]}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section title={svc.displayName}>
              {svc.running ? (
                <Action
                  title="Stop Service"
                  icon={{ source: Icon.Stop, tintColor: Color.Red }}
                  onAction={() => runAction("stop", svc)}
                />
              ) : (
                <Action
                  title="Start Service"
                  icon={{ source: Icon.Play, tintColor: Color.Green }}
                  onAction={() => runAction("start", svc)}
                />
              )}
              <Action
                title="Restart Service"
                icon={Icon.RotateClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => runAction("restart", svc)}
              />
              <Action.Push
                title="View Service Logs"
                icon={Icon.Terminal}
                shortcut={{ modifiers: ["cmd"], key: "l" }}
                target={<ServiceLogsView service={svc} />}
              />
              {svc.connectionHint && (
                <Action.CopyToClipboard
                  title="Copy Connection Info"
                  content={svc.connectionHint}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              <Action
                title="Uninstall Service Package"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => handleUninstallService(svc)}
              />
            </ActionPanel.Section>

            <ActionPanel.Section title="Stack Operations">
              <Action
                title="Start Database Stack"
                icon={Icon.Bolt}
                shortcut={Keyboard.Shortcut.Common.Duplicate}
                onAction={handleStartDbStack}
              />
              <Action
                title="Stop Database Stack"
                icon={Icon.Stop}
                shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                onAction={handleStopDbStack}
              />
              <Action
                title="Stop All Services"
                icon={Icon.Power}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                onAction={handleStopAll}
              />
              <Action
                title="Refresh Status"
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                onAction={refresh}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter ServBay services by name, category, or status..."
    >
      {error && services.length === 0 && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Read ServBay Status"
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
      <List.Section
        title="Running Services"
        subtitle={
          running.length > 0
            ? `${running.length} active · ${formatBytes(totalRss)} RAM`
            : "0 active"
        }
      >
        {running.map(renderItem)}
      </List.Section>
      <List.Section
        title="Stopped Services"
        subtitle={`${stopped.length} idle`}
      >
        {stopped.map(renderItem)}
      </List.Section>
    </List>
  );
}

export default function ServBayServicesCommand() {
  if (!isServBayInstalled()) return <ServBayNotInstalledView />;
  return <ServBayServicesCommandContent />;
}
