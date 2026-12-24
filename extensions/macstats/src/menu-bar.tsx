import { Icon, MenuBarExtra, open } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { batteryDetail, bytes, getStats, percent, rate } from "./system";

export default function Command() {
  const { data: stats, error, isLoading } = usePromise(getStats);

  return (
    <MenuBarExtra icon={Icon.Gauge} title={stats ? percent(stats.cpu) : undefined} isLoading={isLoading}>
      {!stats && error && (
        <MenuBarExtra.Item icon={Icon.Warning} title="Couldn't Read System Stats" tooltip={error.message} />
      )}
      {stats && (
        <>
          <MenuBarExtra.Item icon={Icon.MemoryChip} title={`CPU  ${percent(stats.cpu)}`} />
          <MenuBarExtra.Item
            icon={Icon.MemoryStick}
            title={`Memory  ${percent(stats.memoryUsed / stats.memoryTotal)}`}
            subtitle={`${bytes(stats.memoryUsed, 1024)} of ${bytes(stats.memoryTotal, 1024)}`}
          />
          <MenuBarExtra.Item
            icon={Icon.Network}
            title={`Network  ↓ ${rate(stats.networkIn)}`}
            subtitle={`↑ ${rate(stats.networkOut)}`}
          />
          <MenuBarExtra.Item
            icon={Icon.HardDrive}
            title={`Disk  ${percent(stats.diskUsed / stats.diskTotal)}`}
            subtitle={`${bytes(stats.diskTotal - stats.diskUsed)} free`}
          />
          {stats.gpu !== undefined && <MenuBarExtra.Item icon={Icon.Layers} title={`GPU  ${percent(stats.gpu)}`} />}
          {stats.battery && (
            <MenuBarExtra.Item
              icon={Icon.Battery}
              title={`Battery  ${percent(stats.battery.level)}`}
              subtitle={batteryDetail(stats.battery)}
            />
          )}
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title="Open Activity Monitor"
              onAction={() => open("/System/Applications/Utilities/Activity Monitor.app")}
            />
          </MenuBarExtra.Section>
        </>
      )}
    </MenuBarExtra>
  );
}
