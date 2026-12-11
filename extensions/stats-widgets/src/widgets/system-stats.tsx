import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { cpus, loadavg, totalmem } from "node:os";
import { promisify } from "node:util";
import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import {
  type Battery,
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
type CommandReadGauge = "memory" | "disk" | "battery";
type Stats = { cpu?: Cpu; memory?: Memory; disk?: Disk; battery?: Battery; failedReads: CommandReadGauge[] };
type ShownGauges = { cpu: boolean; memory: boolean; disk: boolean; battery: boolean };
const NO_STATS: Stats = { failedReads: [] };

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

function cpuSampler(): () => Cpu {
  let previous = sumCpuTimes(cpus());
  return () => {
    const current = sumCpuTimes(cpus());
    const cpu = {
      usage: roundToStep(cpuUsage(previous, current), ONE_PERCENT),
      user: roundToStep(cpuTimeShare(previous, current, "user"), ONE_PERCENT),
      system: roundToStep(cpuTimeShare(previous, current, "sys"), ONE_PERCENT),
      loadAverage: roundToStep(loadavg()[0], 0.1),
    };
    previous = current;
    return cpu;
  };
}

function useStats(refreshMs: number, { cpu, memory, disk, battery }: ShownGauges) {
  const [stats, setStats] = useState<Stats>();
  const [refreshRequests, setRefreshRequests] = useState(0);
  const lastRead = useRef(NO_STATS);

  useEffect(() => {
    if (!cpu && !memory && !disk && !battery) {
      setStats(NO_STATS);
      return;
    }
    const sampleCpu = cpu ? cpuSampler() : undefined;
    let isSampling = false;
    const readBatteryThrottled = readAtMostEvery(BATTERY_REFRESH_MS, readBattery);
    const sample = async () => {
      const failedReads: CommandReadGauge[] = [];
      const readOrKeepLast = async <G extends CommandReadGauge>(gauge: G, read: () => Promise<Stats[G]>) => {
        try {
          return await read();
        } catch {
          failedReads.push(gauge);
          return lastRead.current[gauge];
        }
      };
      lastRead.current = {
        cpu: sampleCpu?.(),
        memory: memory ? await readOrKeepLast("memory", readMemory) : undefined,
        disk: disk ? await readOrKeepLast("disk", readStartupDisk) : undefined,
        battery: battery ? await readOrKeepLast("battery", readBatteryThrottled) : undefined,
        failedReads,
      };
      const next = lastRead.current;
      setStats((shown) => (JSON.stringify(shown) === JSON.stringify(next) ? shown : next));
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
  }, [refreshMs, cpu, memory, disk, battery, refreshRequests]);

  return { stats, refresh: () => setRefreshRequests((count) => count + 1) };
}

const ACTIVITY_MONITOR_TABS = { CPU: 0, Memory: 1, Energy: 2, Disk: 3 };
type ActivityMonitorTab = keyof typeof ACTIVITY_MONITOR_TABS;

const OPEN_ACTIVITY_MONITOR_ON_TAB_UNLESS_RUNNING = `
  pgrep -xq "Activity Monitor" || defaults write com.apple.ActivityMonitor SelectedTab -int "$1"
  open -a "Activity Monitor"
`;

async function openActivityMonitorTab(tab: ActivityMonitorTab) {
  await execFileAsync("/bin/sh", [
    "-c",
    OPEN_ACTIVITY_MONITOR_ON_TAB_UNLESS_RUNNING,
    "sh",
    String(ACTIVITY_MONITOR_TABS[tab]),
  ]);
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

function MemoryGauge({ memory, isStale }: { memory?: Memory; isStale: boolean }) {
  const fraction = memory && memory.used / totalmem();
  return (
    <Widget.Gauges.Item
      id="memory"
      isStale={isStale}
      actions={gaugeClickActions("Memory")}
      {...gaugeText("Memory", "RAM", fraction, memory && `${formatGigabytes(memory.used)} GB`)}
      tooltip={memory && memoryTooltip(memory)}
      icon={{ source: "memory-stick.svg", tintColor: Color.PrimaryText }}
      fraction={fraction}
      color={memory && (memory.pressure ? PRESSURE_COLORS[memory.pressure.level] : loadColor(memory.used / totalmem()))}
    />
  );
}

function DiskGauge({ disk, isStale }: { disk?: Disk; isStale: boolean }) {
  const fraction = disk && 1 - disk.freeGigabytes / disk.totalGigabytes;
  return (
    <Widget.Gauges.Item
      id="disk"
      isStale={isStale}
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

function BatteryGauge({ battery, isStale }: { battery: Battery; isStale: boolean }) {
  return (
    <Widget.Gauges.Item
      id="battery"
      isStale={isStale}
      actions={gaugeClickActions("Energy")}
      {...gaugeText("Battery", "BAT", battery.fraction, batterySubtitle(battery), batteryDialDetail(battery))}
      tooltip={battery.status}
      icon={isCharging(battery) ? Icon.BatteryCharging : Icon.Battery}
      fraction={battery.fraction}
      color={chargeColor(battery.fraction)}
    />
  );
}

function hasReading({ cpu, memory, disk, battery }: Stats): boolean {
  return Boolean(cpu || memory || disk || battery);
}

function EmptyState({ stats, isOnlyGaugeBattery }: { stats?: Stats; isOnlyGaugeBattery: boolean }) {
  if (stats?.failedReads.length)
    return <Widget.EmptyState title="Couldn't read stats" subtitle="Choose Refresh from the card menu to try again" />;
  if (isOnlyGaugeBattery)
    return <Widget.EmptyState title="No battery found" subtitle="Enable another gauge in the widget settings" />;
  return <Widget.EmptyState title="No stats selected" subtitle="Enable a gauge in the widget settings" />;
}

export default function SystemStats() {
  const { showCpu, showMemory, showDisk, showBattery, gaugeStyle, refreshSeconds } =
    getPreferenceValues<Preferences.Widgets.SystemStats>();
  const { stats, refresh } = useStats(Number(refreshSeconds) * 1000, {
    cpu: showCpu,
    memory: showMemory,
    disk: showDisk,
    battery: showBattery,
  });
  const isWaitingOrHasReading = !stats || hasReading(stats);
  const isStale = (gauge: CommandReadGauge) => Boolean(stats?.failedReads.includes(gauge));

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
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      <EmptyState stats={stats} isOnlyGaugeBattery={showBattery && !showCpu && !showMemory && !showDisk} />
      {isWaitingOrHasReading && showCpu && <CpuGauge cpu={stats?.cpu} />}
      {isWaitingOrHasReading && showMemory && <MemoryGauge memory={stats?.memory} isStale={isStale("memory")} />}
      {isWaitingOrHasReading && showDisk && <DiskGauge disk={stats?.disk} isStale={isStale("disk")} />}
      {showBattery && stats?.battery && <BatteryGauge battery={stats.battery} isStale={isStale("battery")} />}
    </Widget.Gauges>
  );
}
