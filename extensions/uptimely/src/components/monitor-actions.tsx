import { Action, ActionPanel, Icon, Keyboard, Toast, showToast } from "@raycast/api";
import { randomUUID } from "node:crypto";

import { dashboardUrl, getClient, showApiErrorToast } from "../lib/raycast";
import type { Monitor } from "../lib/uptimely-client";
import MonitorDetail from "./monitor-detail";

const MUTE_OPTIONS: { label: string; minutes: number }[] = [
  { label: "30 Minutes", minutes: 30 },
  { label: "1 Hour", minutes: 60 },
  { label: "4 Hours", minutes: 240 },
  { label: "24 Hours", minutes: 1440 },
  { label: "7 Days", minutes: 10080 },
];

async function muteAlerts(monitor: Monitor, minutes: number, label: string): Promise<void> {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Muting alerts for ${monitor.name}` });
  try {
    const result = await getClient().muteMonitorAlerts(monitor.id, minutes, randomUUID());
    toast.style = Toast.Style.Success;
    toast.title = `Alerts muted for ${label.toLowerCase()}`;
    toast.message = result.alerts_muted_until
      ? `${monitor.name} keeps being checked; paging resumes ${new Date(result.alerts_muted_until).toLocaleString()}`
      : monitor.name;
  } catch (error) {
    await toast.hide();
    await showApiErrorToast(error, "Could not mute alerts");
  }
}

async function unmuteAlerts(monitor: Monitor): Promise<void> {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Unmuting alerts for ${monitor.name}` });
  try {
    await getClient().unmuteMonitorAlerts(monitor.id);
    toast.style = Toast.Style.Success;
    toast.title = "Alerts resumed";
    toast.message = monitor.name;
  } catch (error) {
    await toast.hide();
    await showApiErrorToast(error, "Could not unmute alerts");
  }
}

export default function MonitorActions(props: {
  monitor: Monitor;
  target?: string;
  uptime?: number | null;
  showDetailsAction?: boolean;
  onRefresh?: () => void;
}) {
  const { monitor, target, uptime, showDetailsAction = true, onRefresh } = props;
  const link = dashboardUrl({ monitorId: monitor.id });

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {showDetailsAction && (
          <Action.Push
            title="Show Details"
            icon={Icon.Sidebar}
            target={<MonitorDetail monitor={monitor} target={target} uptime={uptime} />}
          />
        )}
        <Action.OpenInBrowser title="Open in Uptimely" url={link} />
        {target && /^https?:\/\//i.test(target) && <Action.OpenInBrowser title="Open Monitored URL" url={target} />}
      </ActionPanel.Section>
      <ActionPanel.Section title="Alerts">
        <ActionPanel.Submenu
          title="Mute Alerts…"
          icon={Icon.BellDisabled}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
        >
          {MUTE_OPTIONS.map((option) => (
            <Action
              key={option.minutes}
              title={option.label}
              // Mute state is not shown in the list, so there is nothing to refresh (saves N+2 requests).
              onAction={() => muteAlerts(monitor, option.minutes, option.label)}
            />
          ))}
        </ActionPanel.Submenu>
        <Action
          title="Unmute Alerts"
          icon={Icon.Bell}
          shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
          onAction={() => unmuteAlerts(monitor)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {target && (
          <Action.CopyToClipboard
            title="Copy Monitored URL"
            content={target}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
        <Action.CopyToClipboard
          title="Copy Uptimely Link"
          content={link}
          shortcut={Keyboard.Shortcut.Common.CopyDeeplink}
        />
        <Action.CopyToClipboard title="Copy Monitor ID" content={monitor.id} />
        {onRefresh && (
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
}
