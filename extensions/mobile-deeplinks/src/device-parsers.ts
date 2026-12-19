export interface BootedSimulator {
  udid: string;
  name: string;
  runtime: string;
}

export interface AndroidDevice {
  serial: string;
  model?: string;
  state: string;
}

export interface PhysicalIosDevice {
  identifier: string;
  udid: string;
  name: string;
  model?: string;
  osVersion?: string;
  connectionState: string;
  transportType?: string;
}

export interface InstalledIosApp {
  bundleIdentifier: string;
  name: string;
  version?: string;
  builtByDeveloper: boolean;
  defaultApp: boolean;
  removable: boolean;
  hidden: boolean;
}

interface RawSimctlDevice {
  udid?: unknown;
  name?: unknown;
  state?: unknown;
  isAvailable?: unknown;
}

interface RawSimctlOutput {
  devices?: Record<string, RawSimctlDevice[]>;
}

function formatRuntimeName(runtimeId: string): string {
  const prefix = "com.apple.CoreSimulator.SimRuntime.";
  const raw = runtimeId.startsWith(prefix)
    ? runtimeId.slice(prefix.length)
    : runtimeId;
  const parts = raw.split("-");
  if (parts.length >= 2) {
    const os = parts[0];
    const version = parts.slice(1).join(".");
    return `${os} ${version}`;
  }
  return raw;
}

export function parseSimctlBootedDevices(jsonText: string): BootedSimulator[] {
  const parsed = JSON.parse(jsonText) as RawSimctlOutput;
  const devicesByRuntime = parsed.devices ?? {};
  const result: BootedSimulator[] = [];

  for (const [runtimeId, devices] of Object.entries(devicesByRuntime)) {
    if (!Array.isArray(devices)) {
      continue;
    }
    const runtime = formatRuntimeName(runtimeId);
    for (const device of devices) {
      if (
        typeof device.udid === "string" &&
        typeof device.name === "string" &&
        device.state === "Booted" &&
        device.isAvailable !== false
      ) {
        result.push({
          udid: device.udid,
          name: device.name,
          runtime,
        });
      }
    }
  }

  return result.sort((a, b) => a.name.localeCompare(b.name));
}

export function parseAdbDevicesOutput(stdout: string): AndroidDevice[] {
  const lines = stdout.split(/\r?\n/);
  const devices: AndroidDevice[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (
      !line ||
      line.startsWith("List of devices attached") ||
      line.startsWith("*")
    ) {
      continue;
    }
    const tokens = line.split(/\s+/);
    if (tokens.length < 2) {
      continue;
    }
    const [serial, state, ...rest] = tokens;
    if (state !== "device") {
      continue;
    }
    let model: string | undefined;
    for (const token of rest) {
      if (token.startsWith("model:")) {
        model = token.slice("model:".length).replace(/_/g, " ");
        break;
      }
    }
    devices.push({ serial, model, state });
  }

  return devices;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

export function parseDevicectlDevices(jsonText: string): PhysicalIosDevice[] {
  const parsed = JSON.parse(jsonText) as { result?: { devices?: unknown[] } };
  const rawDevices = Array.isArray(parsed?.result?.devices)
    ? parsed.result.devices
    : [];
  const devices: PhysicalIosDevice[] = [];

  for (const item of rawDevices) {
    const entry = asRecord(item);
    if (!entry) {
      continue;
    }
    const props = asRecord(entry.properties);
    const hwProps =
      asRecord(props?.hardware) ?? asRecord(entry.hardwareProperties);
    const connProps =
      asRecord(props?.connection) ?? asRecord(entry.connectionProperties);
    const stateProps = asRecord(props?.state);
    const softwareProps = asRecord(props?.software);
    const legacyDeviceProps = asRecord(entry.deviceProperties);

    const reality = asString(hwProps?.reality)?.toLowerCase();
    if (reality === "simulated") {
      continue;
    }

    const platform = asString(hwProps?.platform)?.toLowerCase();
    const deviceType = asString(hwProps?.deviceType)?.toLowerCase();
    const isIosFamily =
      platform === "ios" ||
      platform === "ipados" ||
      deviceType === "iphone" ||
      deviceType === "ipad";
    if (!isIosFamily) {
      continue;
    }

    const transportType = asString(connProps?.transportType);
    let connectionState =
      asString(connProps?.state)?.toLowerCase() ??
      asString(connProps?.tunnelState)?.toLowerCase() ??
      "unknown";
    // devicectl lists paired USB devices as available even when their tunnel is idle.
    if (
      connectionState === "disconnected" &&
      transportType?.toLowerCase() === "wired" &&
      asString(connProps?.pairingState)?.toLowerCase() === "paired"
    ) {
      connectionState = "available";
    }
    const isReachable =
      connectionState === "connected" || connectionState === "available";
    if (!isReachable) {
      continue;
    }

    const identifier = asString(entry.identifier);
    const udid = asString(hwProps?.udid) ?? identifier;
    if (!udid) {
      continue;
    }

    const name =
      asString(stateProps?.name) ??
      asString(legacyDeviceProps?.name) ??
      asString(hwProps?.marketingName) ??
      udid;

    const model =
      asString(hwProps?.marketingName) ?? asString(hwProps?.productType);
    const osVersionObj = asRecord(softwareProps?.osVersionNumber);
    const osVersion =
      asString(osVersionObj?.stringValue) ??
      asString(legacyDeviceProps?.osVersionNumber);
    devices.push({
      identifier: identifier ?? udid,
      udid,
      name,
      model,
      osVersion,
      connectionState,
      transportType,
    });
  }

  return devices.sort((a, b) => {
    if (a.connectionState !== b.connectionState) {
      return a.connectionState === "connected" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

export function parseDevicectlApps(jsonText: string): InstalledIosApp[] {
  const parsed = JSON.parse(jsonText) as { result?: { apps?: unknown[] } };
  const rawApps = Array.isArray(parsed?.result?.apps) ? parsed.result.apps : [];
  const apps: InstalledIosApp[] = [];

  for (const item of rawApps) {
    const entry = asRecord(item);
    if (!entry) {
      continue;
    }
    const bundleIdentifier = asString(entry.bundleIdentifier);
    if (!bundleIdentifier) {
      continue;
    }
    const hidden = entry.hidden === true;
    const appClip = entry.appClip === true;
    const internalApp = entry.internalApp === true;
    if (hidden || appClip || internalApp) {
      continue;
    }

    apps.push({
      bundleIdentifier,
      name: asString(entry.name) ?? bundleIdentifier,
      version: asString(entry.version),
      builtByDeveloper: entry.builtByDeveloper === true,
      defaultApp: entry.defaultApp === true,
      removable: entry.removable !== false,
      hidden,
    });
  }

  return apps.sort((a, b) => {
    if (a.builtByDeveloper !== b.builtByDeveloper) {
      return a.builtByDeveloper ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}
