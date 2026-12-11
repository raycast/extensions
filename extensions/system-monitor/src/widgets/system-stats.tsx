import { cpus, loadavg } from "node:os";
import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { openActivityMonitor } from "../components/Actions";
import { colorForPressurePercent } from "../components/MetadataLabel";
import { parseBatteryLevelPercent } from "../lib/battery-level";
import { getBootVolumeStorageWithoutSubprocess } from "../lib/disk-info";
import { colorForMemoryPressure } from "../lib/memory-pressure";
import { getMemoryStats } from "../lib/memory-stats";
import { cpuTimeShare, cpuUsage, roundToStep, sumCpuTimes } from "../lib/widget-stats";
import { detectBattery, getBatteryData } from "../Power/PowerUtils";
import { convertMinutesToHours, formatMegabytesAsGigabytes } from "../utils";

const FIRST_CPU_SAMPLE_WINDOW_MS = 500;
const BATTERY_REFRESH_MS = 30_000;
const READ_TIMEOUT_MS = 2000;
const ONE_PERCENT = 0.01;
const TENTH_OF_A_GIGABYTE_IN_MEGABYTES = 102.4;
const TIME_REMAINING_STILL_CALCULATING = 65535;

type Cpu = { usage: number; user: number; system: number; loadAverage: number };
type Memory = { used: number; total: number; compressed: number; swapUsed: number; pressureLevel: string };
type Disk = { freeGigabytes: number; totalGigabytes: number };
type Battery = {
  fraction: number;
  isCharging: boolean;
  onAcPower: boolean;
  timeRemaining?: string;
  condition: string;
  cycleCount: string;
};
type CommandReadGauge = "memory" | "disk" | "battery";
type Stats = { cpu?: Cpu; memory?: Memory; disk?: Disk; battery?: Battery; failedReads: CommandReadGauge[] };
type ShownGauges = { cpu: boolean; memory: boolean; disk: boolean; battery: boolean };
const NO_STATS: Stats = { failedReads: [] };

async function readMemory(): Promise<Memory> {
  const { memUsed, memTotal, compressed, swapUsed, pressureLevel } = await getMemoryStats(READ_TIMEOUT_MS);
  return {
    used: roundToStep(memUsed, TENTH_OF_A_GIGABYTE_IN_MEGABYTES),
    total: memTotal,
    compressed: roundToStep(compressed, TENTH_OF_A_GIGABYTE_IN_MEGABYTES),
    swapUsed: roundToStep(swapUsed, TENTH_OF_A_GIGABYTE_IN_MEGABYTES),
    pressureLevel,
  };
}

async function readStartupDisk(): Promise<Disk> {
  const { totalAvailableStorage, totalSize } = await getBootVolumeStorageWithoutSubprocess();
  return { freeGigabytes: Math.round(Number(totalAvailableStorage)), totalGigabytes: Math.round(Number(totalSize)) };
}

async function readBattery(): Promise<Battery | undefined> {
  if (!(await detectBattery(READ_TIMEOUT_MS))) return undefined;
  const { batteryLevel, isCharging, isOnAcPower, timeRemaining, condition, cycleCount } =
    await getBatteryData(READ_TIMEOUT_MS);
  const percent = parseBatteryLevelPercent(batteryLevel);
  if (percent === null) throw new Error(`Unexpected battery level: ${batteryLevel}`);
  const hasTimeRemaining = timeRemaining > 0 && timeRemaining < TIME_REMAINING_STILL_CALCULATING;
  return {
    fraction: percent / 100,
    isCharging,
    onAcPower: isOnAcPower,
    timeRemaining: hasTimeRemaining ? convertMinutesToHours(timeRemaining) : undefined,
    condition,
    cycleCount,
  };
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
    let isSuperseded = false;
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
      const next = {
        cpu: sampleCpu?.(),
        memory: memory ? await readOrKeepLast("memory", readMemory) : undefined,
        disk: disk ? await readOrKeepLast("disk", readStartupDisk) : undefined,
        battery: battery ? await readOrKeepLast("battery", readBatteryThrottled) : undefined,
        failedReads,
      };
      if (isSuperseded) return;
      lastRead.current = next;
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
      isSuperseded = true;
      clearTimeout(firstSample);
      clearInterval(timer);
    };
  }, [refreshMs, cpu, memory, disk, battery, refreshRequests]);

  return { stats, refresh: () => setRefreshRequests((count) => count + 1) };
}

const ACTIVITY_MONITOR_RADIO_BUTTONS = { CPU: 1, Memory: 2, Energy: 3, Disk: 4 };
type ActivityMonitorTab = keyof typeof ACTIVITY_MONITOR_RADIO_BUTTONS;

function ActivityMonitorTabAction({ tab }: { tab: ActivityMonitorTab }) {
  return (
    <Action
      title={`Open ${tab} in Activity Monitor`}
      icon={Icon.Bolt}
      onAction={() => openActivityMonitor(ACTIVITY_MONITOR_RADIO_BUTTONS[tab])}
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

function usageColor(fraction: number): Color {
  return colorForPressurePercent(fraction * 100);
}

function chargeColor(fraction: number): Color {
  return colorForPressurePercent((1 - fraction) * 100);
}

function CpuGauge({ cpu }: { cpu?: Cpu }) {
  return (
    <Widget.Gauges.Item
      id="cpu"
      actions={gaugeClickActions("CPU")}
      {...gaugeText("CPU", "CPU", cpu?.usage, `${cpus().length} cores`)}
      tooltip={cpu && `User ${percent(cpu.user)} · System ${percent(cpu.system)} · Load ${cpu.loadAverage.toFixed(1)}`}
      icon={Icon.ComputerChip}
      fraction={cpu?.usage}
      color={cpu && usageColor(cpu.usage)}
    />
  );
}

function memoryTooltip({ total, compressed, swapUsed, pressureLevel }: Memory): string {
  return [
    `of ${formatMegabytesAsGigabytes(total)}`,
    `Compressed ${formatMegabytesAsGigabytes(compressed)}`,
    `Swap ${formatMegabytesAsGigabytes(swapUsed)}`,
    `Pressure ${pressureLevel.toLowerCase()}`,
  ].join(" · ");
}

function MemoryGauge({ memory, isStale }: { memory?: Memory; isStale: boolean }) {
  const fraction = memory && memory.used / memory.total;
  return (
    <Widget.Gauges.Item
      id="memory"
      isStale={isStale}
      actions={gaugeClickActions("Memory")}
      {...gaugeText("Memory", "RAM", fraction, memory && formatMegabytesAsGigabytes(memory.used))}
      tooltip={memory && memoryTooltip(memory)}
      icon={{ source: "memory-stick.svg", tintColor: Color.PrimaryText }}
      fraction={fraction}
      color={memory && (colorForMemoryPressure(memory.pressureLevel) ?? usageColor(memory.used / memory.total))}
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
      color={fraction === undefined ? undefined : usageColor(fraction)}
    />
  );
}

function batterySubtitle(battery: Battery): string {
  const { timeRemaining, onAcPower, isCharging } = battery;
  if (timeRemaining) return isCharging ? `${timeRemaining} until full` : `${timeRemaining} left`;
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
      tooltip={`Condition ${battery.condition.toLowerCase()} · ${battery.cycleCount} cycles`}
      icon={battery.isCharging ? Icon.BatteryCharging : Icon.Battery}
      fraction={battery.fraction}
      color={chargeColor(battery.fraction)}
    />
  );
}

function hasReading({ cpu, memory, disk, battery }: Stats): boolean {
  return Boolean(cpu || memory || disk || battery);
}

function EmptyState({ stats, isOnlyGaugeBattery }: { stats?: Stats; isOnlyGaugeBattery: boolean }) {
  if (!stats) return <Widget.EmptyState title="Reading stats" />;
  if (stats.failedReads.length)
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
          <Action title="Open Activity Monitor" icon={Icon.Bolt} onAction={() => openActivityMonitor()} />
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
