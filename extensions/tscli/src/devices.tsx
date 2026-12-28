import { listDevices } from "./api/tscli";
import { DeviceListView } from "./components/DeviceListView";
import { ErrorList } from "./components/ErrorList";
import { sortDevices } from "./lib/format";
import { syncDevicesWidgetSnapshot } from "./lib/widgetSync";
import { isMullvad } from "./types";
import { usePromise } from "@raycast/utils";

/** COMPARISON #1 — All Devices (✅, mullvad filter parity via tag:mullvad-exit-node). */
export default function Devices() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const devices = await listDevices();
    void syncDevicesWidgetSnapshot(); // foreground fetch = widget freshness signal (see lib/widgetSync)
    return devices;
  }, []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="All Devices" />;

  const devices = sortDevices((data ?? []).filter((d) => !isMullvad(d)));
  return (
    <DeviceListView
      title="All Devices"
      devices={devices}
      loading={isLoading}
      showOwner
      reload={() => void revalidate()}
    />
  );
}
