import { getDevices, getStatus, sortDevices } from "../lib/tailscale";
import type { Device, StatusResponse } from "../lib/types";
import { useCliPromise } from "./useCliPromise";

type DeviceFilter = (device: Device, status: StatusResponse) => boolean;

export function useDeviceList(filter?: DeviceFilter) {
  return useCliPromise(async () => {
    const status = await getStatus();
    const devices = getDevices(status);
    return sortDevices(filter ? devices.filter((device) => filter(device, status)) : devices);
  });
}
