import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { useEffect } from "react";
import { getBatteryIcon, getHealthIcon, getUsageColor } from "../utils/icons";
import { getMolePathSafe } from "../utils/mole";
import { formatBytes, formatPercent, type MoleStatus } from "../utils/parsers";

export default function SystemHealth() {
  const molePath = getMolePathSafe();
  if (!molePath) {
    return (
      <Widget.List
        layout="rows"
        isLoading={false}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Mole Not Found" subtitle="Install Mole or set the binary path in preferences." />
      </Widget.List>
    );
  }

  return <UsageList molePath={molePath} />;
}

async function loadStatus(molePath: string): Promise<MoleStatus> {
  const { stdout } = await promisify(execFile)(molePath, ["status", "--json"], { timeout: 15000 });
  return JSON.parse(stdout);
}

interface Reading {
  title: string;
  icon: Widget.List.Item.Props["icon"];
  text?: string;
  tooltip?: string;
}

const pressureColors = new Map([
  ["normal", Color.Green],
  ["warning", Color.Orange],
  ["critical", Color.Red],
]);

function isPercent(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 100;
}

function usage(title: string, source: Icon, value: number | undefined): Reading {
  if (!isPercent(value)) return { title, icon: source };
  return { title, icon: { source, tintColor: getUsageColor(value) }, text: formatPercent(value) };
}

function getReadings(data: MoleStatus): Reading[] {
  const disk = data.disks?.[0];
  const battery = data.batteries?.[0];
  const score = data.health_score;
  const pressure = typeof data.memory?.pressure === "string" ? data.memory.pressure.trim().toLowerCase() : "";
  const power = data.thermal?.system_power;
  const free = disk && Number.isFinite(disk.total) && Number.isFinite(disk.used) ? disk.total - disk.used : undefined;

  // Raycast fills columns in groups of three. Keep missing readings in their original positions.
  return [
    usage("CPU", Icon.ComputerChip, data.cpu?.usage),
    usage("Memory", Icon.MemoryChip, data.memory?.used_percent),
    usage("Disk", Icon.HardDrive, disk?.used_percent),
    {
      title: "Health",
      icon: isPercent(score) ? getHealthIcon(score) : Icon.Heart,
      text: isPercent(score) ? `${score}/100` : undefined,
      tooltip: data.health_score_msg,
    },
    {
      title: "Pressure",
      icon: { source: Icon.Gauge, tintColor: pressureColors.get(pressure) },
      text: pressure ? pressure.charAt(0).toUpperCase() + pressure.slice(1) : undefined,
      tooltip: "Memory Pressure",
    },
    {
      title: "Free Disk",
      icon: Icon.CircleProgress,
      text: free !== undefined && disk.total > 0 && disk.used >= 0 && free >= 0 ? formatBytes(free) : undefined,
    },
    {
      title: "Battery",
      icon: isPercent(battery?.percent) ? getBatteryIcon(battery.percent, battery.status) : Icon.Battery,
      text: isPercent(battery?.percent) ? `${battery.percent}% ${battery.status ?? ""}`.trim() : undefined,
    },
    {
      title: "Power",
      icon: Icon.Bolt,
      text: Number.isFinite(power) && power >= 0 ? `${power.toFixed(1)} W` : undefined,
    },
    {
      title: "Uptime",
      icon: Icon.Clock,
      text: typeof data.uptime === "string" ? data.uptime.trim() || undefined : undefined,
    },
  ];
}

function UsageList({ molePath }: { molePath: string }) {
  const { data, error, isLoading, revalidate } = usePromise(loadStatus, [molePath], {
    onError: () => {
      // Show failures in the card without displaying a toast during background refresh.
    },
  });

  // Raycast runs the manifest interval only while the widget is hidden.
  useEffect(() => {
    if (isLoading) return;
    const timer = setInterval(revalidate, 60_000);
    return () => clearInterval(timer);
  }, [isLoading, revalidate]);

  const actions = (
    <ActionPanel>
      <Action
        title="Open System Status"
        onAction={() => launchCommand({ name: "system-status", type: LaunchType.UserInitiated })}
      />
      {!isLoading && <Action title="Refresh" onAction={revalidate} />}
    </ActionPanel>
  );

  const readings = data && !error ? getReadings(data) : [];

  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      <Widget.EmptyState title="Status Unavailable" subtitle="Refresh or open System Status for details." />
      {readings.some((item) => item.text) &&
        readings.map((item) => (
          <Widget.List.Item
            key={item.title}
            title={item.title}
            icon={item.icon}
            accessories={[{ text: item.text ?? "—", tooltip: item.tooltip }]}
          />
        ))}
    </Widget.List>
  );
}
