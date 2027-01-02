import {
  Action,
  Alert,
  Clipboard,
  confirmAlert,
  Icon,
  launchCommand,
  LaunchType,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { fastestDns, FIX_TITLES, onWifi, wifiUnavailable, type FixId } from "../lib/diagnose";
import {
  currentDns,
  DNS_PRESETS,
  flushDns,
  isCustomDns,
  sameServers,
  renewDhcp,
  serviceForInterface,
  setDns,
  toggleWifi,
  trafficPort,
  wifiInterface,
} from "../lib/fixes";
import { buildMainModel } from "../lib/model";
import { mainReport } from "../lib/report";
import { readNames } from "../lib/raycast/helper-app";
import { savePreviousDns, saveAuthorization, type PreviousDns } from "../lib/raycast/storage";
import type { Readings } from "../lib/types";
import Radar from "../views/radar";
import { SiteForm } from "../views/site-check";
import SwitchDns from "./switch-dns";

const LOCATION_SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices";
/**
 * System Settings → Wi-Fi and → Network. Both identifiers are System Settings' own sidebar entries (its
 * Sidebar.plist and the Wi-Fi.appex / Network.appex extensions on macOS 26.6), the same since Ventura's
 * System Settings (macOS 13), so they hold on macOS 15 and 26.
 */
export const WIFI_SETTINGS = "x-apple.systempreferences:com.apple.wifi-settings-extension";
const NETWORK_SETTINGS = "x-apple.systempreferences:com.apple.Network-Settings.extension";

/** Open Wi-Fi Settings and Open Network Settings (the Wi-Fi item and Addresses). */
export function SettingsActions() {
  return (
    <>
      <Action.Open title="Open Wi-Fi Settings" icon={Icon.Wifi} target={WIFI_SETTINGS} />
      <Action.Open title="Open Network Settings" icon={Icon.Network} target={NETWORK_SETTINGS} />
    </>
  );
}

async function withToast(title: string, done: string, fn: () => Promise<void>, after?: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await fn();
    toast.style = Toast.Style.Success;
    toast.title = done;
    after?.();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await toast.hide();
    // Canceled by you (the password prompt): nothing failed, so no red toast.
    if (message === "Canceled") return;
    await showFailureToast(error, { title: failureTitle(title) });
  }
}

/** "Flushing DNS cache…" → "Couldn't flush the DNS cache": one plain title per fix. */
function failureTitle(progress: string): string {
  const titles: Record<string, string> = {
    "Asking for Location access…": "Couldn't get Location access",
    "Reconnecting Wi-Fi…": "Couldn't reconnect Wi-Fi",
    "Flushing DNS cache…": "Couldn't flush the DNS cache",
    "Asking the router for a new address…": "Couldn't renew the address",
    "Restoring previous DNS…": "Couldn't restore the DNS servers",
  };
  return titles[progress] ?? (progress.startsWith("Switching DNS") ? "Couldn't switch DNS" : "That didn't work");
}

async function grantLocation(onDone?: () => void) {
  await withToast(
    "Asking for Location access…",
    "Location allowed",
    async () => {
      const names = await readNames(false, true);
      if (!names) throw new Error("No answer from the helper app");
      await saveAuthorization(names.authorization);
      if (names.authorization === "denied") {
        await open(LOCATION_SETTINGS);
        throw new Error("Location is turned off for Wi-Fi Status. Turn it on in System Settings.");
      }
      if (names.authorization !== "authorized") throw new Error("No answer to the Location prompt");
    },
    onDone,
  );
}

export async function restartWifi(iface: string | null) {
  await withToast("Reconnecting Wi-Fi…", "Wi-Fi reconnected", async () => {
    const wifi = iface ?? (await wifiInterface());
    if (!wifi) throw new Error("No Wi-Fi interface");
    await toggleWifi(wifi);
  });
}

/** The network port that carries traffic: the default route's physical interface, else Wi-Fi. */
function trafficInterface(readings: Readings | null): string | null {
  return readings ? trafficPort(readings.route, readings.wifi?.interfaceName ?? null) : null;
}

/**
 * Switches the DNS servers of the service that carries traffic. Servers you set by hand are never overwritten
 * silently: Wi-Fi Status asks first and keeps them for Restore Previous DNS (Compare and Switch DNS).
 */
export async function switchDns(preset: keyof typeof DNS_PRESETS, iface: string | null, onDone?: () => void) {
  const title = DNS_PRESETS[preset].title;
  let service: string | null = null;
  try {
    const port = iface ?? (await wifiInterface());
    service = port ? await serviceForInterface(port) : null;
    if (!service) throw new Error("Couldn't find the network service for this connection");
    const current = await currentDns(service);
    if (isCustomDns(current) && !sameServers(current, DNS_PRESETS[preset].servers)) {
      const go = await confirmAlert({
        title: "Replace your DNS servers?",
        message: `${service} uses DNS servers set by hand: ${current.join(", ")}. ${
          preset === "router" ? "Router (Automatic) removes them" : `${title} replaces them`
        }. Restore Previous DNS in Compare and Switch DNS puts them back.`,
        primaryAction: { title: preset === "router" ? "Remove" : "Replace", style: Alert.ActionStyle.Destructive },
        dismissAction: { title: "Cancel" },
      });
      if (!go) return;
      await savePreviousDns(service, current);
    }
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't switch DNS" });
    return;
  }
  const target = service;
  await withToast(
    `Switching DNS to ${title}…`,
    `DNS: ${title}`,
    () => setDns(target, DNS_PRESETS[preset].servers),
    onDone,
  );
}

/** Puts back the DNS servers a switch replaced (saved when you confirmed the switch). */
export async function restoreDns(previous: PreviousDns, onDone?: () => void) {
  await withToast(
    "Restoring previous DNS…",
    `DNS: ${previous.servers.join(", ")}`,
    async () => {
      await setDns(previous.service, previous.servers);
      await savePreviousDns(previous.service, null);
    },
    onDone,
  );
}

interface FixActionProps {
  fix: FixId;
  readings: Readings | null;
  onChange?: () => void;
  /** Selects another item of the main view (Nearby Networks, Speed); without it those fixes are left out. */
  select?: (id: string) => void;
  /** Starts the speed test in the main view's Speed pane. */
  runSpeedTest?: () => void;
}

/** One action per fix the extension can do itself. */
export function FixAction({ fix, readings, onChange, select, runSpeedTest }: FixActionProps) {
  const iface = readings?.wifi?.interfaceName ?? null;
  const gateway = readings?.route.gateway ?? null;
  switch (fix) {
    case "grant-location":
      return <Action title={FIX_TITLES["grant-location"]} icon={Icon.Wifi} onAction={() => grantLocation(onChange)} />;
    case "open-location-settings":
      return <Action.Open title={FIX_TITLES["open-location-settings"]} icon={Icon.Gear} target={LOCATION_SETTINGS} />;
    case "open-radar":
      return <Action.Push title={FIX_TITLES["open-radar"]} icon={Icon.Compass} target={<Radar />} />;
    case "open-channel-scan":
      return select ? (
        <Action title={FIX_TITLES["open-channel-scan"]} icon={Icon.BarChart} onAction={() => select("nearby")} />
      ) : null;
    case "open-router-admin":
      // Only a plain IPv4 router address makes a usable admin page link.
      return gateway && /^\d+\.\d+\.\d+\.\d+$/.test(gateway) ? (
        <Action.OpenInBrowser title={FIX_TITLES["open-router-admin"]} icon={Icon.Globe} url={`http://${gateway}`} />
      ) : null;
    case "restart-wifi":
      // Only when Wi-Fi carries the traffic: on a cable, reconnecting Wi-Fi changes nothing.
      if (readings && !onWifi(readings) && !wifiUnavailable(readings)) return null;
      return <Action title={FIX_TITLES["restart-wifi"]} icon={Icon.Repeat} onAction={() => restartWifi(iface)} />;
    case "switch-dns-fastest": {
      // Only switch to a resolver that measured faster; otherwise let the user compare.
      const fastest = readings ? fastestDns(readings) : null;
      const preset = fastest?.server === "8.8.8.8" ? "google" : "cloudflare";
      return fastest ? (
        <Action
          title={`Switch DNS to ${fastest.label}`}
          icon={Icon.Switch}
          onAction={() => switchDns(preset, trafficInterface(readings), onChange)}
        />
      ) : (
        <Action.Push title="Compare and Switch DNS" icon={Icon.Switch} target={<SwitchDns />} />
      );
    }
    case "flush-dns":
      return (
        <Action
          title={FIX_TITLES["flush-dns"]}
          icon={Icon.Trash}
          onAction={() => withToast("Flushing DNS cache…", "DNS cache flushed", () => flushDns(), onChange)}
        />
      );
    case "renew-dhcp": {
      const port = trafficInterface(readings) ?? iface;
      return port ? (
        <Action
          title={FIX_TITLES["renew-dhcp"]}
          icon={Icon.ArrowClockwise}
          onAction={() =>
            withToast(
              "Asking the router for a new address…",
              "Asked the router for a new address",
              // The port that carries traffic (Ethernet too), not always Wi-Fi.
              () => renewDhcp(port),
              onChange,
            )
          }
        />
      ) : null;
    }
    case "open-login-page":
      return (
        <Action.OpenInBrowser
          title={FIX_TITLES["open-login-page"]}
          icon={Icon.Key}
          url={readings?.captive?.loginUrl ?? "http://captive.apple.com/hotspot-detect.html"}
        />
      );
    case "copy-support-report":
      return readings ? (
        <Action
          title={FIX_TITLES["copy-support-report"]}
          icon={Icon.Clipboard}
          onAction={async () => {
            const model = buildMainModel(readings, [], () => "");
            await Clipboard.copy(mainReport(model, readings, { forSupport: true }));
            await showToast({ style: Toast.Style.Success, title: "Copied report for your provider" });
          }}
        />
      ) : null;
    case "open-site-wont-load":
      return <Action.Push title={FIX_TITLES["open-site-wont-load"]} icon={Icon.Globe} target={<SiteForm />} />;
    case "open-diagnose-connection":
      return (
        <Action
          title={FIX_TITLES["open-diagnose-connection"]}
          icon={Icon.Wifi}
          onAction={() =>
            launchCommand({ name: "is-it-the-wifi", type: LaunchType.UserInitiated }).catch((e) =>
              showFailureToast(e, { title: "Couldn't open Wi-Fi Status" }),
            )
          }
        />
      );
    case "run-speed-test":
      return (
        <Action
          title={FIX_TITLES["run-speed-test"]}
          icon={Icon.Gauge}
          onAction={() => {
            if (runSpeedTest) {
              select?.("speed");
              runSpeedTest();
            } else
              void launchCommand({
                name: "is-it-the-wifi",
                type: LaunchType.UserInitiated,
                context: { select: "speed", runSpeedTest: true },
              }).catch((e) => showFailureToast(e, { title: "Couldn't start the speed test" }));
          }}
        />
      );
    case "check-ip-reputation":
      return readings?.publicIp?.ip ? (
        <Action.OpenInBrowser
          title={FIX_TITLES["check-ip-reputation"]}
          icon={Icon.Shield}
          url={`https://www.abuseipdb.com/check/${readings.publicIp.ip}`}
        />
      ) : null;
  }
}
