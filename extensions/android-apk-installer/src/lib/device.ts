import { Alert, confirmAlert, getPreferenceValues, showHUD, showToast, Toast } from "@raycast/api";
import path from "node:path";
import {
  connect,
  DeviceState,
  disconnect,
  getDeviceProps,
  installApk,
  InstallError,
  InstallOptions,
  listDevices,
  macAddressOf,
  uninstallPackage,
  waitUntilAuthorized,
} from "./adb";
import { discoverDevices, FoundDevice } from "./discovery";
import { errorMessage } from "./exec";
import { addressOf, SavedDevice, updateDevice, upsertDevice } from "./storage";

async function authorize(adb: string, address: string, state: DeviceState, toast: Toast, isUsb = false) {
  if (state === "device") return;
  toast.title = "Allow debugging on the device";
  toast.message = "Choose “Allow” (tick “Always allow from this computer”)";
  await waitUntilAuthorized(adb, address, isUsb);
}

/** A cable-connected device can't be dialed: it's either listed by adb or unplugged. */
async function usbState(adb: string, serial: string, name: string): Promise<DeviceState> {
  const state = (await listDevices(adb))[serial];
  if (!state || state === "offline") throw new Error(`${name} isn't connected. Plug it in with a USB cable.`);
  return state;
}

async function isExpectedDevice(adb: string, address: string, entry: SavedDevice): Promise<boolean> {
  if (!entry.serial) return true;
  const { serial } = await getDeviceProps(adb, address);
  return serial === entry.serial;
}

/** Recognizes a saved device among found devices: by MAC address, or by Bonjour names when a MAC is unknown. */
function findSavedDevice(entry: SavedDevice, found: FoundDevice[]): FoundDevice | undefined {
  return found.find((device) => {
    if (entry.mac && device.mac) return device.mac === entry.mac;
    const names = entry.mdnsNames ?? [];
    return names.length > 0 && device.mdnsNames.some((name) => names.includes(name));
  });
}

/**
 * Connects to a saved device. If it doesn't answer at its saved address (the router gave it a new IP),
 * finds it on the network again and saves the new address.
 */
export async function ensureConnected(adb: string, entry: SavedDevice, toast: Toast): Promise<string> {
  const address = addressOf(entry);
  if (entry.usb) {
    await authorize(adb, address, await usbState(adb, address, entry.name), toast, true);
    return address;
  }
  let firstError: unknown;
  try {
    await authorize(adb, address, await connect(adb, address), toast);
    if (await isExpectedDevice(adb, address, entry)) return address;
    await disconnect(adb, address);
    firstError = new Error(`A different device is now at ${address}.`);
  } catch (error) {
    firstError = error;
  }

  toast.title = `Looking for ${entry.name} on the network…`;
  toast.message = undefined;
  const match = findSavedDevice(entry, await discoverDevices());
  if (!match)
    throw new Error(`${errorMessage(firstError)} ${entry.name} wasn't found anywhere else on the network either.`);
  if (!match.adbPort) {
    throw new Error(
      `${entry.name} is at ${match.host}, but ADB is off there. Turn on USB/network debugging on the device.`,
    );
  }
  const newAddress = `${match.host}:${match.adbPort}`;
  if (newAddress === address) throw firstError;

  toast.title = `Connecting to ${entry.name} at ${match.host}…`;
  await authorize(adb, newAddress, await connect(adb, newAddress), toast);
  if (!(await isExpectedDevice(adb, newAddress, entry))) {
    await disconnect(adb, newAddress);
    throw new Error(`The device at ${newAddress} isn't ${entry.name}.`);
  }
  await updateDevice(entry.id, { host: match.host, port: match.adbPort, mac: match.mac ?? entry.mac });
  return newAddress;
}

export interface ConnectTarget {
  host: string;
  port: number;
  name?: string;
  mac?: string;
  mdnsNames?: string[];
  /** Connected by cable: `host` is the USB serial. */
  usb?: boolean;
}

/** Connects to a device for the first time, waits for the "Allow debugging" prompt and saves it. */
export async function connectAndSave(adb: string, target: ConnectTarget): Promise<SavedDevice | undefined> {
  const address = addressOf(target);
  const label = target.name ?? address;
  const toast = await showToast({ style: Toast.Style.Animated, title: `Connecting to ${label}…` });
  try {
    const state = target.usb ? await usbState(adb, address, label) : await connect(adb, address);
    await authorize(adb, address, state, toast, target.usb);
    const props = await getDeviceProps(adb, address);
    const mac = target.usb ? undefined : (target.mac ?? (await macAddressOf(target.host)));
    const entry: SavedDevice = {
      id: `${target.usb ? "usb:" : ""}${props.serial ?? mac ?? address}`,
      name: target.name ?? props.deviceName ?? props.model ?? target.host,
      host: target.host,
      port: target.port,
      mac,
      serial: props.serial,
      model: [props.manufacturer, props.model].filter(Boolean).join(" ") || undefined,
      kind: props.kind,
      usb: target.usb,
      mdnsNames: target.mdnsNames,
    };
    const becameDefault = await upsertDevice(entry);
    toast.style = Toast.Style.Success;
    toast.title = `Connected to ${entry.name}`;
    toast.message = becameDefault ? "APKs will be installed on this device" : undefined;
    return entry;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't connect to ${label}`;
    toast.message = errorMessage(error);
    return undefined;
  }
}

/**
 * Installs one APK. If the device refuses because of a different signing key or a newer installed
 * version, asks whether to uninstall first (deletes the app's data) or downgrade, and retries.
 */
async function installWithRecovery(
  adb: string,
  address: string,
  file: string,
  options: InstallOptions,
  toast: Toast,
): Promise<void> {
  const name = path.basename(file);
  try {
    await installApk(adb, address, file, options);
    return;
  } catch (error) {
    if (!(error instanceof InstallError)) throw error;
    const failure: InstallError = error;

    if (failure.kind === "signature" && failure.packageName) {
      const confirmed = await confirmAlert({
        title: `Uninstall ${failure.packageName} and reinstall?`,
        message: `The app on the device was signed with a different key, so ${name} can't update it. Uninstalling deletes the app's data and settings on the device.`,
        icon: { source: "extension-icon.png" },
        primaryAction: { title: "Uninstall and Reinstall", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) throw new Error(`${failure.message} Kept the installed app.`);
      toast.style = Toast.Style.Animated;
      toast.title = `Uninstalling ${failure.packageName}…`;
      await uninstallPackage(adb, address, failure.packageName);
      toast.title = `Installing ${name}…`;
      await installApk(adb, address, file, options);
      return;
    }

    if (failure.kind === "downgrade" && !options.allowDowngrade) {
      const confirmed = await confirmAlert({
        title: "Install the older version?",
        message: `A newer version is already installed on the device. ${name} will replace it and keep the app's data. To always allow this, turn on “Allow downgrades” in the extension preferences.`,
        icon: { source: "extension-icon.png" },
        primaryAction: { title: "Install Older Version" },
      });
      if (!confirmed) throw new Error(`${failure.message} Kept the installed version.`);
      toast.style = Toast.Style.Animated;
      toast.title = `Installing ${name}…`;
      await installApk(adb, address, file, { ...options, allowDowngrade: true });
      return;
    }

    throw failure;
  }
}

export function isApk(file: string): boolean {
  return path.extname(file).toLowerCase() === ".apk";
}

/**
 * Installs APKs one by one and reports the outcome. Success is reported only when every APK was
 * installed: with a HUD for no-view commands, or a toast in views. Returns true on full success.
 */
export async function installOnDevice(
  adb: string,
  entry: SavedDevice,
  files: string[],
  options: { skipped?: string[]; reportSuccess: "hud" | "toast" },
): Promise<boolean> {
  const { allowDowngrade, grantPermissions } = getPreferenceValues<Preferences>();
  const skippedNote = options.skipped?.length ? `Skipped (not .apk): ${options.skipped.join(", ")}` : undefined;
  const toast = await showToast({ style: Toast.Style.Animated, title: `Connecting to ${entry.name}…` });

  let address: string;
  try {
    address = await ensureConnected(adb, entry, toast);
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't connect to ${entry.name}`;
    toast.message = errorMessage(error);
    return false;
  }

  const failures: { name: string; reason: string }[] = [];
  for (const [index, file] of files.entries()) {
    const name = path.basename(file);
    toast.title = files.length > 1 ? `Installing ${index + 1} of ${files.length}…` : `Installing on ${entry.name}…`;
    toast.message = name;
    try {
      await installWithRecovery(adb, address, file, { allowDowngrade, grantPermissions }, toast);
    } catch (error) {
      failures.push({ name, reason: errorMessage(error) });
    }
  }

  const installed = files.length - failures.length;
  const successTitle =
    files.length === 1
      ? `Installed ${path.basename(files[0])} on ${entry.name}`
      : `Installed ${installed} APKs on ${entry.name}`;

  if (failures.length === 0 && !skippedNote) {
    if (options.reportSuccess === "hud") {
      await toast.hide();
      await showHUD(`✅ ${successTitle}`);
    } else {
      toast.style = Toast.Style.Success;
      toast.title = successTitle;
      toast.message = undefined;
    }
    return true;
  }

  if (failures.length === 0) {
    // Everything selected that could be installed was installed; keep the toast up to report what was skipped.
    toast.style = Toast.Style.Success;
    toast.title = successTitle;
    toast.message = skippedNote;
    return true;
  }

  toast.style = Toast.Style.Failure;
  if (files.length === 1) {
    toast.title = `Couldn't install ${failures[0].name}`;
    toast.message = [failures[0].reason, skippedNote].filter(Boolean).join("\n");
  } else {
    toast.title =
      failures.length === files.length
        ? `Couldn't install any of ${files.length} APKs`
        : `Installed ${installed} of ${files.length} APKs`;
    toast.message = [...failures.map((failure) => `${failure.name}: ${failure.reason}`), skippedNote]
      .filter(Boolean)
      .join("\n");
  }
  return false;
}
