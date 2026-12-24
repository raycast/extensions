import { Action, ActionPanel, Cache, Color, Icon, Widget } from "@raycast/api";
import { useState } from "react";
import { bytes, percent, rate } from "../system";
import { useStats } from "../use-stats";

const ACTIVITY_MONITOR = "/System/Applications/Utilities/Activity Monitor.app";
const HISTORY_MS = 10 * 60 * 1000; // keep ten minutes of readings
const cache = new Cache();

type Reading = { time: number; value: number };
type History = { cpu: Reading[]; memory: Reading[]; gpu: Reading[]; network: Reading[] };
const EMPTY: History = { cpu: [], memory: [], gpu: [], network: [] };

// Each widget run starts fresh, so history lives in the cache between runs.
function loadHistory(): History {
  try {
    return { ...EMPTY, ...(JSON.parse(cache.get("history") ?? "") as Partial<History>) };
  } catch {
    return EMPTY;
  }
}

export default function SystemHistory() {
  const [history, setHistory] = useState<History>(loadHistory);
  const { stats, error, isLoading } = useStats(2000, (s) => {
    setHistory((h) => {
      const now = Date.now();
      const keep = (readings: Reading[], value: number) =>
        [...readings, { time: now, value }].filter((r) => r.time > now - HISTORY_MS);
      const next = {
        cpu: keep(h.cpu, s.cpu * 100),
        memory: keep(h.memory, (s.memoryUsed / s.memoryTotal) * 100),
        gpu: s.gpu === undefined ? h.gpu : keep(h.gpu, s.gpu * 100),
        network: keep(h.network, s.networkIn),
      };
      cache.set("history", JSON.stringify(next));
      return next;
    });
  });

  const now = Date.now();
  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.Open title="Open Activity Monitor" target={ACTIVITY_MONITOR} icon={Icon.Gauge} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Couldn't read system stats" subtitle={error?.message} />
      {stats && (
        <>
          <Widget.Charts.Item
            title="CPU"
            points={history.cpu}
            start={now - HISTORY_MS}
            end={now}
            min={0}
            max={100}
            color={Color.Blue}
            accessories={[{ text: percent(stats.cpu) }]}
          />
          <Widget.Charts.Item
            title="Memory"
            points={history.memory}
            start={now - HISTORY_MS}
            end={now}
            min={0}
            max={100}
            color={Color.Purple}
            accessories={[
              { text: `${bytes(stats.memoryUsed, 1024)} · ${percent(stats.memoryUsed / stats.memoryTotal)}` },
            ]}
          />
          {stats.gpu !== undefined && (
            <Widget.Charts.Item
              title="GPU"
              points={history.gpu}
              start={now - HISTORY_MS}
              end={now}
              min={0}
              max={100}
              color="#FF2D55"
              accessories={[{ text: percent(stats.gpu) }]}
            />
          )}
          <Widget.Charts.Item
            title="Network"
            points={history.network}
            start={now - HISTORY_MS}
            end={now}
            min={0}
            color="#30B0C7"
            accessories={[{ text: `↓ ${rate(stats.networkIn)}` }, { text: `↑ ${rate(stats.networkOut)}` }]}
          />
        </>
      )}
    </Widget.Charts>
  );
}
