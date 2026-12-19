import {
  Action,
  ActionPanel,
  Color,
  environment,
  Icon,
  Image,
  launchCommand,
  LaunchType,
  open,
  Widget,
} from "@raycast/api";
import {
  defaultMetrics,
  Device,
  health,
  Machine,
  MachineMetric,
  period,
  quotaLabel,
  remainingPercent,
  summaryWindows,
} from "./model";
import type { RingSettings, RingWindow } from "./provider-rings";
import { meterColor, quotaMeters, quotaWarning } from "./quota-meter";

export function OverviewAction({ id }: { id?: string }) {
  return (
    <Action
      title="Show T3 Code Activity"
      icon={Icon.List}
      onAction={() =>
        launchCommand({
          name: "overview",
          type: LaunchType.UserInitiated,
          context: { id },
        })
      }
    />
  );
}

export function ThreadAction({ url }: { url: string }) {
  return <Action title="Open Thread in T3 Code" icon="icon.png" onAction={() => open(url)} />;
}

export function CardActions({
  id,
  url,
  configureUsage,
  hideEnvironments,
}: {
  id?: string;
  url?: string;
  configureUsage?: boolean;
  hideEnvironments?: boolean;
}) {
  return (
    <ActionPanel>
      {url && <ThreadAction url={url} />}
      <OverviewAction id={id} />
      {configureUsage && (
        <Action
          title="Configure Providers and Pools"
          icon={Icon.Gear}
          onAction={() => launchCommand({ name: "configure-rings", type: LaunchType.UserInitiated })}
        />
      )}
      {hideEnvironments && (
        <Action
          title="Hide Environments in Widgets"
          icon={Icon.EyeDisabled}
          onAction={() => launchCommand({ name: "hidden-environments", type: LaunchType.UserInitiated })}
        />
      )}
    </ActionPanel>
  );
}

const devices: Record<Device, string> = {
  laptop: "devices/laptop.svg",
  desktop: "devices/desktop.svg",
  server: "devices/server.svg",
  linux: "devices/linux.svg",
  cloud: "devices/cloud.svg",
  "mac-mini": "devices/mac-mini.svg",
  "mac-studio": "devices/mac-studio.svg",
};

export function deviceIcon(device: Device = "server", tintColor: Color.ColorLike = Color.PrimaryText) {
  return { source: devices[device] ?? devices.server, tintColor };
}

const logos = new Map<string, Image.ImageLike>([
  ["codex", { source: "providers/codex.svg", tintColor: Color.PrimaryText }],
  ["claudeAgent", { source: "providers/claude.svg", tintColor: "#D97757" }],
  ["antigravity", "providers/antigravity.png"],
  ["gemini", "providers/gemini.png"],
  ["anthropic", { source: "providers/anthropic.svg", tintColor: Color.PrimaryText }],
  ["ollama", { source: "providers/ollama.svg", tintColor: Color.PrimaryText }],
  ["openrouter", { source: "providers/openrouter.svg", tintColor: Color.PrimaryText }],
]);

export function providerIcon(driver: string, fallback = Icon.Gauge) {
  return logos.get(driver === "openai" ? "codex" : driver) ?? { source: fallback, tintColor: Color.SecondaryText };
}

export function machineIcon(machine: Machine) {
  const { status } = health(machine);
  const color = status === "Inactive" ? Color.SecondaryText : status === "Overloaded" ? Color.Red : Color.Green;
  return { value: deviceIcon(machine.device, color), tooltip: machine.name + " · " + status };
}

const ramIcon = { source: "memory.svg", tintColor: Color.SecondaryText };

function metric(icon: Image.ImageLike, value: string, tooltip: string): Widget.Accessory {
  return { icon, tooltip, text: { value, color: parseInt(value) >= 90 ? Color.Red : Color.SecondaryText } };
}

const offlineIcon = { source: Icon.WifiDisabled, tintColor: Color.SecondaryText };

export function metrics(machine: Machine, selected: MachineMetric[] = defaultMetrics): Widget.Accessory[] {
  // Unreachable machines show the offline icon, paired or not. An unpaired machine
  // shows Link again once link discovery reports it reachable.
  if (!machine.online) return [{ icon: offlineIcon, tooltip: "Offline" }];
  if (!machine.local && !machine.connected)
    return [{ text: "Link", icon: Icon.Link, tooltip: "Link in T3 Code Activity" }];
  const h = health(machine);
  return selected.map((key): Widget.Accessory => {
    switch (key) {
      case "cpu":
        return metric(Icon.ComputerChip, h.cpu, "CPU usage");
      case "memory":
        return metric(ramIcon, h.ram, "Memory used");
      case "diskUsage":
        return metric(Icon.HardDrive, h.disk, "Disk used");
      case "diskSpace":
        return {
          icon: Icon.HardDrive,
          text: { value: h.diskFree, color: Color.SecondaryText },
          tooltip: "Free disk space",
        };
      case "threads":
        return {
          icon: Icon.SpeechBubble,
          text: { value: String(h.running ?? "—"), color: h.running ? Color.Green : Color.SecondaryText },
          tooltip: "Active threads",
        };
    }
  });
}

export const workingSpinner = "working.svg";

export function quotaText(w: RingWindow, suffix = "") {
  const left = remainingPercent(w);
  const warning = quotaWarning(left);
  return {
    value: Math.round(w.totalLeft ?? left) + "%" + suffix,
    color: warning === "red" ? Color.Red : warning === "orange" ? Color.Orange : Color.PrimaryText,
  };
}

export function quotas(
  windows: RingWindow[],
  hint: string,
  spinner?: Image.ImageLike,
  settings?: RingSettings,
): Widget.Accessory[] {
  const accessories: Widget.Accessory[] = spinner ? [{ icon: spinner, tooltip: "Working" }] : [];
  if (!windows.length) return [...accessories, { text: hint }];
  const summary: RingWindow[] = windows[0]?.breakdown ? windows : summaryWindows(windows);
  const { style, colors, textColors } = settings ?? {};
  const meters =
    style && style !== "none" ? quotaMeters(style, summary.map(remainingPercent), environment.appearance, colors) : [];
  const texts = summary.map((w) => quotaText(w));
  const units = summary.map(period);
  if (style === "nested") {
    const tooltip = summary
      .map((w, i) => (i === 0 ? "Outer" : "Inner") + " · " + units[i] + " · " + texts[i].value + " left")
      .join("\n");
    accessories.push({ icon: meters[0], tooltip });
  }
  for (const [i, w] of summary.entries()) {
    const text = texts[i];
    const unit = units[i];
    const tooltip =
      quotaLabel(w) +
      " · " +
      text.value +
      " left" +
      (w.breakdown ? " " + w.breakdown : "") +
      (w.resetsAt ? " · Resets " + new Date(w.resetsAt).toLocaleString() : "");
    if (unit.length <= 5) accessories.push({ text: { value: unit, color: Color.SecondaryText }, tooltip });
    // Keep icons and text separate so changing digit counts don't move the rings.
    if (style === "rings") accessories.push({ icon: meters[i], tooltip });
    const left = remainingPercent(w);
    const custom = textColors?.[i];
    const color = quotaWarning(left)
      ? text.color
      : custom || (style === "nested" ? meterColor(left, i, environment.appearance, colors) : text.color);
    accessories.push({ text: { value: text.value, color }, tooltip });
  }
  return accessories;
}
