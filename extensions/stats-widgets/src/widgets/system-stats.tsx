import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { cpus, loadavg, totalmem } from "node:os";
import { promisify } from "node:util";
import { Action, ActionPanel, Color, getPreferenceValues, Icon, showToast, Toast, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  type Battery,
  type CpuTimes,
  compressedMemoryBytes,
  cpuTimeShare,
  cpuUsage,
  formatGigabytes,
  isCharging,
  type MemoryPressure,
  type PressureLevel,
  parseBattery,
  parseMemoryPressure,
  roundToStep,
  sumCpuTimes,
  usedMemoryBytes,
} from "../stats";

const execFileAsync = promisify(execFile);
const READ_TIMEOUT_MS = 2000;
const FIRST_CPU_SAMPLE_WINDOW_MS = 500;
const BATTERY_REFRESH_MS = 30_000;
const ONE_PERCENT = 0.01;
const TENTH_OF_A_GIGABYTE = 1024 ** 3 / 10;
const DECIMAL_GIGABYTE = 1000 ** 3;

type Cpu = { usage: number; user: number; system: number; loadAverage: number };
type Memory = { used: number; compressed: number; pressure?: MemoryPressure };
type Disk = { freeGigabytes: number; totalGigabytes: number };
type Stats = { cpu?: Cpu; memory?: Memory; disk?: Disk; battery?: Battery };
type ShownGauges = { cpu: boolean; memory: boolean; disk: boolean; battery: boolean };

async function readCommand(file: string, args: string[] = []): Promise<string> {
  const { stdout } = await execFileAsync(file, args, { timeout: READ_TIMEOUT_MS });
  return stdout;
}

async function readMemoryPressureIfAvailable(): Promise<MemoryPressure | undefined> {
  try {
    const sysctl = await readCommand("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level", "vm.swapusage"]);
    const { level, swapUsedBytes } = parseMemoryPressure(sysctl);
    return { level, swapUsedBytes: roundToStep(swapUsedBytes, TENTH_OF_A_GIGABYTE) };
  } catch {
    return undefined;
  }
}

async function readMemory(): Promise<Memory> {
  const [vmStat, pressure] = await Promise.all([readCommand("/usr/bin/vm_stat"), readMemoryPressureIfAvailable()]);
  return {
    used: roundToStep(usedMemoryBytes(vmStat), TENTH_OF_A_GIGABYTE),
    compressed: roundToStep(compressedMemoryBytes(vmStat), TENTH_OF_A_GIGABYTE),
    pressure,
  };
}

async function readStartupDisk(): Promise<Disk> {
  const { blocks, bavail, bsize } = await statfs("/");
  return {
    freeGigabytes: Math.round((bavail * bsize) / DECIMAL_GIGABYTE),
    totalGigabytes: Math.round((blocks * bsize) / DECIMAL_GIGABYTE),
  };
}

async function readBattery(): Promise<Battery | undefined> {
  return parseBattery(await readCommand("/usr/bin/pmset", ["-g", "batt"]));
}

function readAtMostEvery<T>(intervalMs: number, read: () => Promise<T>): () => Promise<T> {
  let readAt = 0;
  let latest: Promise<T>;
  return () => {
    if (Date.now() - readAt >= intervalMs) {
      readAt = Date.now();
      latest = read().catch((error) => {
        readAt = 0;
        throw error;
      });
    }
    return latest;
  };
}

function readCpu(previous: CpuTimes, current: CpuTimes): Cpu {
  return {
    usage: roundToStep(cpuUsage(previous, current), ONE_PERCENT),
    user: roundToStep(cpuTimeShare(previous, current, "user"), ONE_PERCENT),
    system: roundToStep(cpuTimeShare(previous, current, "sys"), ONE_PERCENT),
    loadAverage: roundToStep(loadavg()[0], 0.1),
  };
}

function useStats(refreshMs: number, { cpu, memory, disk, battery }: ShownGauges): Stats | undefined {
  const [stats, setStats] = useState<Stats>();

  useEffect(() => {
    let previous = sumCpuTimes(cpus());
    let lastRead: Stats = {};
    let isSampling = false;
    const readBatteryThrottled = readAtMostEvery(BATTERY_REFRESH_MS, readBattery);
    const sample = async () => {
      const current = sumCpuTimes(cpus());
      lastRead = {
        cpu: cpu ? readCpu(previous, current) : undefined,
        memory: memory ? await readMemory().catch(() => lastRead.memory) : undefined,
        disk: disk ? await readStartupDisk().catch(() => lastRead.disk) : undefined,
        battery: battery ? await readBatteryThrottled().catch(() => lastRead.battery) : undefined,
      };
      const next = lastRead;
      setStats((shown) => (JSON.stringify(shown) === JSON.stringify(next) ? shown : next));
      previous = current;
    };
    const sampleUnlessBusy = async () => {
      if (isSampling) return;
      isSampling = true;
      try {
        await sample();
      } finally {
        isSampling = false;
      }
    };
    const firstSample = setTimeout(sampleUnlessBusy, FIRST_CPU_SAMPLE_WINDOW_MS);
    const timer = setInterval(sampleUnlessBusy, refreshMs);
    return () => {
      clearTimeout(firstSample);
      clearInterval(timer);
    };
  }, [refreshMs, cpu, memory, disk, battery]);

  return stats;
}

const ACTIVITY_MONITOR_TABS = { CPU: 0, Memory: 1, Energy: 2, Disk: 3 };
type ActivityMonitorTab = keyof typeof ACTIVITY_MONITOR_TABS;

const OPEN_ACTIVITY_MONITOR_ON_TAB_UNLESS_RUNNING = `
  pgrep -xq "Activity Monitor" || defaults write com.apple.ActivityMonitor SelectedTab -int "$1"
  open -a "Activity Monitor"
`;

async function openActivityMonitorTab(tab: ActivityMonitorTab) {
  try {
    await execFileAsync("/bin/sh", [
      "-c",
      OPEN_ACTIVITY_MONITOR_ON_TAB_UNLESS_RUNNING,
      "sh",
      String(ACTIVITY_MONITOR_TABS[tab]),
    ]);
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Could not open Activity Monitor", message: String(error) });
  }
}

function ActivityMonitorTabAction({ tab }: { tab: ActivityMonitorTab }) {
  return (
    <Action
      title={`Open ${tab} in Activity Monitor`}
      icon={Icon.BarChart}
      onAction={() => openActivityMonitorTab(tab)}
    />
  );
}

function gaugeClickActions(tab: ActivityMonitorTab) {
  const { clickableGauges } = getPreferenceValues<Preferences.Widgets.SystemStats>();
  if (!clickableGauges) return undefined;
  return (
    <ActionPanel>
      <ActivityMonitorTabAction tab={tab} />
    </ActionPanel>
  );
}

function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

function gaugeText(
  name: string,
  label: string,
  fraction: number | undefined,
  detail: string | undefined,
  dialDetail = detail,
) {
  const { gaugeStyle } = getPreferenceValues<Preferences.Widgets.SystemStats>();
  if (gaugeStyle === "dial") return { title: dialDetail ? `${name} · ${dialDetail}` : name };
  return {
    title: name,
    value: fraction === undefined ? label : `${label} ${percent(fraction)}`,
    subtitle: detail,
  };
}

function loadColor(fraction: number): Color {
  if (fraction >= 0.85) return Color.Red;
  if (fraction >= 0.6) return Color.Yellow;
  return Color.Green;
}

function chargeColor(fraction: number): Color {
  if (fraction <= 0.1) return Color.Red;
  if (fraction <= 0.2) return Color.Yellow;
  return Color.Green;
}

const PRESSURE_COLORS: Record<PressureLevel, Color> = {
  normal: Color.Green,
  warning: Color.Yellow,
  critical: Color.Red,
};

function CpuGauge({ cpu }: { cpu?: Cpu }) {
  return (
    <Widget.Gauges.Item
      id="cpu"
      actions={gaugeClickActions("CPU")}
      {...gaugeText("CPU", "CPU", cpu?.usage, `${cpus().length} cores`)}
      tooltip={cpu && `User ${percent(cpu.user)} · System ${percent(cpu.system)} · Load ${cpu.loadAverage.toFixed(1)}`}
      icon={Icon.ComputerChip}
      fraction={cpu?.usage}
      color={cpu && loadColor(cpu.usage)}
    />
  );
}

function memoryTooltip({ compressed, pressure }: Memory): string {
  const details = [`of ${formatGigabytes(totalmem())} GB`, `Compressed ${formatGigabytes(compressed)} GB`];
  if (pressure) details.push(`Swap ${formatGigabytes(pressure.swapUsedBytes)} GB`, `Pressure ${pressure.level}`);
  return details.join(" · ");
}

function MemoryGauge({ memory }: { memory?: Memory }) {
  const fraction = memory && memory.used / totalmem();
  return (
    <Widget.Gauges.Item
      id="memory"
      actions={gaugeClickActions("Memory")}
      {...gaugeText("Memory", "RAM", fraction, memory && `${formatGigabytes(memory.used)} GB`)}
      tooltip={memory && memoryTooltip(memory)}
      icon={{ source: "memory-stick.svg", tintColor: Color.PrimaryText }}
      fraction={fraction}
      color={memory && (memory.pressure ? PRESSURE_COLORS[memory.pressure.level] : loadColor(memory.used / totalmem()))}
    />
  );
}

function DiskGauge({ disk }: { disk?: Disk }) {
  const fraction = disk && 1 - disk.freeGigabytes / disk.totalGigabytes;
  return (
    <Widget.Gauges.Item
      id="disk"
      actions={gaugeClickActions("Disk")}
      {...gaugeText("Disk", "DISK", fraction, disk && `${disk.freeGigabytes} GB free`)}
      tooltip={disk && `of ${disk.totalGigabytes} GB · purgeable space not counted as free`}
      icon={Icon.HardDrive}
      fraction={fraction}
      color={fraction === undefined ? undefined : loadColor(fraction)}
    />
  );
}

function batterySubtitle(battery: Battery): string {
  const { timeRemaining, onAcPower } = battery;
  if (timeRemaining) return isCharging(battery) ? `${timeRemaining} until full` : `${timeRemaining} left`;
  return onAcPower ? "Plugged in" : "On battery";
}

function batteryDialDetail({ timeRemaining, onAcPower }: Battery): string {
  return timeRemaining ?? (onAcPower ? "AC" : "");
}

function BatteryGauge({ battery }: { battery: Battery }) {
  return (
    <Widget.Gauges.Item
      id="battery"
      actions={gaugeClickActions("Energy")}
      {...gaugeText("Battery", "BAT", battery.fraction, batterySubtitle(battery), batteryDialDetail(battery))}
      tooltip={battery.status}
      icon={isCharging(battery) ? Icon.BatteryCharging : Icon.Battery}
      fraction={battery.fraction}
      color={chargeColor(battery.fraction)}
    />
  );
}

export default function SystemStats() {
  const { showCpu, showMemory, showDisk, showBattery, gaugeStyle, refreshSeconds } =
    getPreferenceValues<Preferences.Widgets.SystemStats>();
  const stats = useStats(Number(refreshSeconds) * 1000, {
    cpu: showCpu,
    memory: showMemory,
    disk: showDisk,
    battery: showBattery,
  });
  const isOnlyGaugeAMissingBattery = showBattery && !showCpu && !showMemory && !showDisk && stats && !stats.battery;

  return (
    <Widget.Gauges
      isLoading={!stats}
      variant={gaugeStyle}
      actions={
        <ActionPanel>
          <Action.Open
            title="Open Activity Monitor"
            icon={Icon.BarChart}
            target="/System/Applications/Utilities/Activity Monitor.app"
          />
          <ActivityMonitorTabAction tab="CPU" />
          <ActivityMonitorTabAction tab="Memory" />
          <ActivityMonitorTabAction tab="Disk" />
          <ActivityMonitorTabAction tab="Energy" />
        </ActionPanel>
      }
    >
      {isOnlyGaugeAMissingBattery ? (
        <Widget.EmptyState title="No battery found" subtitle="Enable another gauge in the widget settings" />
      ) : (
        <Widget.EmptyState title="No stats selected" subtitle="Enable a gauge in the widget settings" />
      )}
      {showCpu && <CpuGauge cpu={stats?.cpu} />}
      {showMemory && <MemoryGauge memory={stats?.memory} />}
      {showDisk && <DiskGauge disk={stats?.disk} />}
      {showBattery && stats?.battery && <BatteryGauge battery={stats.battery} />}
    </Widget.Gauges>
  );
}
