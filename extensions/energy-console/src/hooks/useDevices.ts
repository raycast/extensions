import { getPreferenceValues } from "@raycast/api";
import { useCallback } from "react";
import { createEcoFlowService } from "../devices/runtime";
import { batteryOverview } from "../devices/battery-overview";
import { batteryScope, saveBatteryCache } from "../devices/battery-cache";
import { useAsyncValue } from "./useAsyncValue";

export function useDevices() {
  const preferences = getPreferenceValues<Preferences>();
  const scope = batteryScope(preferences);
  const load = useCallback(async () => {
    const devices = await createEcoFlowService().listDeviceSnapshots();
    saveBatteryCache(scope, batteryOverview(devices));
    return preferences.showOfflineDevices ? devices : devices.filter((device) => device.online);
  }, [preferences.showOfflineDevices, scope]);

  return useAsyncValue(load);
}
