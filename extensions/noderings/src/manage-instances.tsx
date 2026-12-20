import { Action, ActionPanel, Alert, Color, Icon, List, Toast, confirmAlert, showToast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  CONSOLE_BASE_URL,
  VirtualMachine,
  VmOperationStatus,
  hasApiToken,
  listVirtualMachines,
  restartVirtualMachine,
  startVirtualMachine,
  stopVirtualMachine,
} from "./api/client";
import { MissingTokenView } from "./components/MissingTokenView";

function statusAppearance(status?: VmOperationStatus): { label: string; color: Color; icon: Icon } {
  switch (status) {
    case "OPERATION_STATUS_STARTED":
      return { label: "Running", color: Color.Green, icon: Icon.CheckCircle };
    case "OPERATION_STATUS_STOPPED":
      return { label: "Stopped", color: Color.Red, icon: Icon.Stop };
    case "OPERATION_STATUS_CREATED":
      return { label: "Provisioning", color: Color.Blue, icon: Icon.Clock };
    case "OPERATION_STATUS_RESTARTED":
      return { label: "Restarting", color: Color.Orange, icon: Icon.ArrowClockwise };
    case "OPERATION_STATUS_REINSTALLING":
      return { label: "Reinstalling", color: Color.Yellow, icon: Icon.Hammer };
    case "OPERATION_STATUS_DELETED":
      return { label: "Deleted", color: Color.SecondaryText, icon: Icon.Trash };
    default:
      return { label: "Unknown", color: Color.SecondaryText, icon: Icon.Circle };
  }
}

function formatMemory(memory?: number): string {
  if (!memory) {
    return "—";
  }
  if (memory >= 1024) {
    const gb = memory / 1024;
    return Number.isInteger(gb) ? `${gb} GB` : `${gb.toFixed(1)} GB`;
  }
  return `${memory} MB`;
}

function formatLocation(vm: VirtualMachine): string {
  return [vm.regionCity, vm.regionCountry].filter(Boolean).join(", ") || vm.regionId || "—";
}

export default function ManageInstancesCommand() {
  const tokenConfigured = hasApiToken();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [isShowingDetail, setIsShowingDetail] = useState(true);

  const { data, isLoading, revalidate } = useCachedPromise(async () => listVirtualMachines(1, 100), [], {
    execute: tokenConfigured,
  });

  if (!tokenConfigured) {
    return (
      <List>
        <MissingTokenView featureName="browse and manage your VPS instances" />
      </List>
    );
  }

  const allVms = (data?.virtualMachines ?? []).filter((vm) => vm.operationStatus !== "OPERATION_STATUS_DELETED");
  const vms = allVms.filter((vm) => statusFilter === "ALL" || vm.operationStatus === statusFilter);

  async function runPowerAction(vm: VirtualMachine, action: "start" | "stop" | "restart") {
    const displayName = vm.hostname || vm.id;
    if (action === "stop" || action === "restart") {
      const confirmed = await confirmAlert({
        title: `${action === "stop" ? "Stop" : "Restart"} ${displayName}?`,
        message:
          action === "stop"
            ? "This will power off the VPS instance."
            : "This will reboot the VPS instance and briefly interrupt active connections.",
        primaryAction: {
          title: action === "stop" ? "Stop Instance" : "Restart Instance",
          style: action === "stop" ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
        },
      });
      if (!confirmed) {
        return;
      }
    }

    const label = action === "start" ? "Starting" : action === "stop" ? "Stopping" : "Restarting";
    const toast = await showToast({ style: Toast.Style.Animated, title: `${label} ${displayName}...` });
    try {
      if (action === "start") {
        await startVirtualMachine(vm.id);
      } else if (action === "stop") {
        await stopVirtualMachine(vm.id);
      } else {
        await restartVirtualMachine(vm.id);
      }
      toast.style = Toast.Style.Success;
      toast.title = `${displayName}: ${action} requested`;
      revalidate();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Failed to ${action} ${displayName}`;
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={isShowingDetail}
      searchBarPlaceholder="Search VPS instances by hostname, IP, region, or provider..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Status" value={statusFilter} onChange={setStatusFilter}>
          <List.Dropdown.Item title="All Instances" value="ALL" />
          <List.Dropdown.Item title="Running" value="OPERATION_STATUS_STARTED" />
          <List.Dropdown.Item title="Stopped" value="OPERATION_STATUS_STOPPED" />
          <List.Dropdown.Item title="Provisioning" value="OPERATION_STATUS_CREATED" />
        </List.Dropdown>
      }
    >
      {vms.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.HardDrive}
          title="No VPS Instances Found"
          description="Deploy a VPS from the NodeRings marketplace to manage it here."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Deploy New VPS on NodeRings"
                url={`${CONSOLE_BASE_URL}/platform/virtual-machines/create`}
              />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        vms.map((vm) => {
          const status = statusAppearance(vm.operationStatus);
          const title = vm.hostname || vm.id;
          const location = formatLocation(vm);
          return (
            <List.Item
              key={vm.id}
              icon={{ source: status.icon, tintColor: status.color }}
              title={title}
              subtitle={isShowingDetail ? undefined : vm.ipv4 || location}
              keywords={[vm.ipv4 ?? "", vm.ipv6 ?? "", vm.providerName ?? "", location, ...(vm.tags ?? [])]}
              accessories={
                isShowingDetail
                  ? [{ tag: { value: status.label, color: status.color } }]
                  : [{ text: location }, { tag: { value: status.label, color: status.color } }]
              }
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Hostname" text={title} />
                      <List.Item.Detail.Metadata.TagList title="Status">
                        <List.Item.Detail.Metadata.TagList.Item text={status.label} color={status.color} />
                      </List.Item.Detail.Metadata.TagList>
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label title="IPv4" text={vm.ipv4 || "—"} />
                      {vm.ipv6 && <List.Item.Detail.Metadata.Label title="IPv6" text={vm.ipv6} />}
                      <List.Item.Detail.Metadata.Label title="Location" text={location} />
                      <List.Item.Detail.Metadata.Label title="Provider" text={vm.providerName || "—"} />
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label
                        title="Specs"
                        text={`${vm.cpu ?? "—"} vCPU • ${formatMemory(vm.memory)} RAM • ${vm.storage ?? "—"} GB Disk`}
                      />
                      {vm.instantAppName ? (
                        <List.Item.Detail.Metadata.Label
                          title="Instant App"
                          text={[vm.instantAppName, vm.instantAppVersion].filter(Boolean).join(" ")}
                        />
                      ) : (
                        vm.distro && <List.Item.Detail.Metadata.Label title="OS" text={vm.distro} />
                      )}
                      {vm.tags && vm.tags.length > 0 && (
                        <List.Item.Detail.Metadata.TagList title="Tags">
                          {vm.tags.map((tag) => (
                            <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} />
                          ))}
                        </List.Item.Detail.Metadata.TagList>
                      )}
                      {vm.createTime && (
                        <List.Item.Detail.Metadata.Label
                          title="Created"
                          text={new Date(vm.createTime).toLocaleDateString()}
                        />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Connect">
                    {vm.ipv4 && <Action.CopyToClipboard title="Copy SSH Command" content={`ssh root@${vm.ipv4}`} />}
                    {vm.ipv4 && <Action.CopyToClipboard title="Copy IPv4 Address" content={vm.ipv4} />}
                    {vm.ipv6 && <Action.CopyToClipboard title="Copy IPv6 Address" content={vm.ipv6} />}
                    <Action.OpenInBrowser
                      title="Open in NodeRings Console"
                      url={`${CONSOLE_BASE_URL}/platform/virtual-machines/${encodeURIComponent(vm.id)}`}
                    />
                    <Action.OpenInBrowser
                      title="Open Web VNC Console"
                      url={`${CONSOLE_BASE_URL}/platform/virtual-machines/${encodeURIComponent(vm.id)}/console`}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section title="Power Controls">
                    {vm.operationStatus === "OPERATION_STATUS_STOPPED" ? (
                      <Action title="Start Instance" icon={Icon.Play} onAction={() => runPowerAction(vm, "start")} />
                    ) : (
                      <>
                        <Action
                          title="Restart Instance"
                          icon={Icon.ArrowClockwise}
                          onAction={() => runPowerAction(vm, "restart")}
                        />
                        <Action
                          title="Stop Instance"
                          icon={Icon.Stop}
                          style={Action.Style.Destructive}
                          onAction={() => runPowerAction(vm, "stop")}
                        />
                      </>
                    )}
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action
                      title={isShowingDetail ? "Hide Details" : "Show Details"}
                      icon={Icon.Sidebar}
                      onAction={() => setIsShowingDetail((prev) => !prev)}
                    />
                    <Action.CopyToClipboard title="Copy Instance ID" content={vm.id} />
                    <Action.OpenInBrowser
                      title="Deploy New VPS"
                      url={`${CONSOLE_BASE_URL}/platform/virtual-machines/create`}
                    />
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
