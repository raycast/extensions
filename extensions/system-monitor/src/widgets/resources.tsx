import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { cpus } from "node:os";
import { setTimeout } from "node:timers/promises";
import { getMemoryStats } from "../lib/memory-stats";

async function cpuUsage(): Promise<number> {
  const sample = () =>
    cpus().reduce(
      (sum, cpu) => ({
        idle: sum.idle + cpu.times.idle,
        total: sum.total + cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle,
      }),
      { idle: 0, total: 0 },
    );
  const before = sample();
  await setTimeout(250);
  const after = sample();
  const total = after.total - before.total;
  return total > 0 ? Math.round((1 - (after.idle - before.idle) / total) * 100) : 0;
}

async function readResources() {
  const [cpu, memory] = await Promise.all([cpuUsage(), getMemoryStats()]);
  return { cpu, memory };
}

export default function SystemResourcesWidget() {
  const {
    data: cachedData,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(readResources, [], {
    onError: () => {},
  });
  const data = error ? undefined : cachedData;
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 15_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open System Monitor"
            icon={Icon.Gauge}
            onAction={() => launchCommand({ name: "system-monitor", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh Resources" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't read system resources" : "Loading system resources"}
        subtitle={error?.message}
      />
      {data && (
        <>
          <Widget.Stats.Item
            title="CPU"
            value={`${data.cpu}%`}
            fraction={data.cpu / 100}
            color={data.cpu >= 85 ? Color.Red : data.cpu >= 60 ? Color.Yellow : Color.Green}
            tooltip="CPU usage sampled over 250 ms"
          />
          <Widget.Stats.Item
            title={`Memory · ${data.memory.pressureLevel}`}
            value={`${Math.round((data.memory.memUsed / data.memory.memTotal) * 100)}%`}
            fraction={data.memory.memUsed / data.memory.memTotal}
            color={data.memory.pressureLevel === "Normal" ? Color.Blue : Color.Red}
            tooltip={`${(data.memory.memUsed / 1024).toFixed(1)} GB used of ${(data.memory.memTotal / 1024).toFixed(1)} GB · Swap ${data.memory.swapUsed.toFixed(0)} MB`}
          />
        </>
      )}
    </Widget.Stats>
  );
}
