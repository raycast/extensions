import type { DeviceSnapshot } from "../types/device";

export function batteryOverview(devices: DeviceSnapshot[], checkedAt = Date.now()) {
  const online = devices.filter((device) => device.online);
  const gauges = online
    .flatMap((device) => {
      const level = device.batteryLevel;
      if (device.quotaError || level === undefined || !Number.isFinite(level) || level < 0 || level > 100) return [];
      return [
        { name: device.name, serial: device.serialNumber, level, input: device.inputWatts, output: device.outputWatts },
      ];
    })
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name) || a.serial.localeCompare(b.serial));
  return {
    checkedAt,
    gauges,
    online: online.length,
    total: devices.length,
    failed: online.filter((device) => device.quotaError).length,
  };
}
export type BatteryOverview = ReturnType<typeof batteryOverview>;

export function compactDeviceName(name: string) {
  const match = /^STREAM (Ultra X|Ultra|AC 5000|5000)-(\d{4})$/i.exec(name);
  return match ? match[2] + " · " + match[1] : name;
}
