import {
  Clipboard,
  Color,
  environment,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  showHUD,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useState } from "react";
import { restartWifi, WIFI_SETTINGS } from "./components/fix-actions";
import { localIpv4, publicIpv4 } from "./lib/collect";
import { exec } from "./lib/exec";
import { readNames } from "./lib/raycast/helper-app";
import { FIX_TITLES, onWifi } from "./lib/diagnose";
import { buildMenuModel, shouldAutoTest, speedTone, type MenuModel } from "./lib/menu-model";
import { buildMainModel } from "./lib/model";
import { fingerprintChanged, networkFingerprint, networkKey } from "./lib/network";
import { collectOnce } from "./lib/raycast/context";
import { isMetered } from "./lib/raycast/speed";
import {
  lastSpeedResult,
  loadAuthorization,
  loadAutoRuns,
  loadPaused,
  savePaused,
  loadFingerprint,
  loadSalt,
  loadKnownNetworks,
  saveAutoRun,
  saveFingerprint,
} from "./lib/raycast/storage";
import { forCache } from "./lib/network";
import { menuRun, pausedLabel } from "./lib/settings";
import { accent, verdictTint } from "./lib/raycast/tone";
import { mainReport } from "./lib/report";
import type { Readings, Tone } from "./lib/types";

const SIGNAL = [Icon.Signal0, Icon.Signal1, Icon.Signal2, Icon.Signal3];
const LAYER_ICONS = [Icon.Wifi, Icon.Network, Icon.Globe, Icon.Hashtag, Icon.Monitor, Icon.Ruler];
/** The main view's item for each number, in the same order. */
const LAYER_ITEMS = ["layer-wifi", "layer-router", "layer-internet", "layer-dns", "mac-path", "mac-path"];
// Neutral grey (reads on a light and a dark menu bar); the warm accent only for a problem.
const BAR_HEX = (t: Tone) => (t === "orange" || t === "red" ? "#FF9F0A" : "#8E8E93");

/** Bars plus a small dot for the VPN (the built-in icons can't show the dot); neutral unless a problem. */
function vpnIcon(model: MenuModel): string {
  const dir = join(environment.supportPath, "menubar");
  mkdirSync(dir, { recursive: true });
  const color = BAR_HEX(model.tone);
  // The same scale as the built-in Signal0-3 icons: three bars, `level` of them lit.
  const level = model.bars ?? 0;
  const bar = (i: number, h: number) =>
    `<rect x="${1 + i * 4}" y="${14 - h}" width="3" height="${h}" rx="1" fill="${color}" fill-opacity="${i < level ? 1 : 0.3}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="16" viewBox="0 0 18 16">${bar(0, 5)}${bar(1, 9)}${bar(2, 13)}<circle cx="15" cy="3" r="2.5" fill="${color}"/></svg>`;
  // The name holds everything the drawing depends on (tone and level): write each one only once.
  const file = join(dir, `vpn-${model.tone}-${level}.svg`);
  if (!existsSync(file)) writeFileSync(file, svg);
  return file;
}

/**
 * Copies a value read only now, on your click: the menu bar's cache never holds the network name, this Mac's
 * address or the public IP (forCache), so nothing to copy is stored between runs.
 */
async function copyNow(what: string, read: () => Promise<string | null>) {
  try {
    const value = await read();
    if (!value) {
      await showHUD(`No ${what} right now`);
      return;
    }
    await Clipboard.copy(value);
    await showHUD(`Copied ${what}`);
  } catch (error) {
    await showFailureToast(error, { title: `Couldn't read the ${what}` });
  }
}

/** Opens the main view (Wi-Fi Status), optionally on one item or with the speed test running. */
function openMain(context?: { select?: string; runSpeedTest?: boolean }) {
  return launchCommand({ name: "is-it-the-wifi", type: LaunchType.UserInitiated, context }).catch((error) =>
    showFailureToast(error, { title: "Couldn't open Wi-Fi Status" }),
  );
}

export default function MenuBar() {
  const [readings, setReadings] = useCachedState<Readings | null>("menu-readings", null);
  const [speed, setSpeed] = useCachedState<Awaited<ReturnType<typeof lastSpeedResult>>>("menu-speed", null);
  const [loading, setLoading] = useState(true);
  // Background checks paused (from the main view or here): no measuring, the last reading greyed.
  const [pausedAt, setPausedAt] = useCachedState<number | null>("menu-paused", null);
  // Copy Wi-Fi Name only once Location is allowed (the helper never asks from here).
  const [namesAllowed, setNamesAllowed] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        setNamesAllowed((await loadAuthorization().catch(() => null)) === "authorized");
        const paused = await loadPaused();
        setPausedAt(paused);
        const run = menuRun(paused !== null);
        if (!run.measure) return;
        const r = await collectOnce(readings, {
          pingCount: 10,
          connections: true,
          medium: true,
          slow: false,
          names: false, // the menu bar never launches the Location helper
          scan: false,
        });
        // Raycast keeps this state on disk: never with the network name, access point, router or public address.
        setReadings(forCache(r));
        // This network's own last test (another network's says nothing about this one).
        setSpeed(await lastSpeedResult(networkKey(r)));
        if (run.autoTest) await maybeAutoTest(r);
      } catch (error) {
        // Only when you opened it: the 2-minute background run never pops an error every time.
        if (environment.launchType === LaunchType.UserInitiated)
          await showFailureToast(error, { title: "Couldn't measure the connection" });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (!readings) {
    // Paused before the first reading: say so, and offer Resume (never an empty, stuck menu).
    if (pausedAt !== null)
      return (
        <MenuBarExtra
          icon={{ source: Icon.Wifi, tintColor: Color.SecondaryText }}
          title="Paused"
          tooltip="Wi-Fi Status: Paused"
        >
          <MenuBarExtra.Item title="Paused" icon={{ source: Icon.Pause, tintColor: Color.SecondaryText }} />
          <MenuBarExtra.Item
            title="Resume Background Checks"
            icon={Icon.Play}
            onAction={async () => {
              await savePaused(false);
              setPausedAt(null);
              await showHUD("Background checks resumed");
            }}
          />
        </MenuBarExtra>
      );
    return <MenuBarExtra icon={Icon.Wifi} isLoading={loading} tooltip="Wi-Fi Status: measuring…" />;
  }
  const model = buildMenuModel(readings, speed);
  const paused = pausedAt !== null;
  const togglePause = async () => {
    try {
      await savePaused(!paused);
      setPausedAt(paused ? null : Date.now());
      await showHUD(paused ? "Background checks resumed" : "Background checks paused");
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't change background checks" });
    }
  };
  // Wi-Fi without a reading: plain Wi-Fi icon. Wi-Fi with a VPN: bars plus a dot. Cable: the plug (the VPN
  // shows in the dropdown), never a weak-signal icon.
  const icon = model.wifiNoReading
    ? { source: Icon.Wifi, tintColor: accent(model.tone) }
    : model.bars === null
      ? { source: Icon.Plug, tintColor: accent(model.tone) }
      : model.vpn
        ? { source: vpnIcon(model) }
        : { source: SIGNAL[model.bars], tintColor: accent(model.tone) };
  // Paused: the last reading, greyed, with "Paused" and when it was taken.
  // What can be copied: this Mac's address on the port that carries traffic, the public IP while online.
  const port = readings.route.physical ?? readings.route.interface ?? null;
  const online = (readings.internet?.received ?? 0) > 0;
  const grey = { source: model.bars === null ? Icon.Wifi : SIGNAL[model.bars], tintColor: Color.SecondaryText };

  return (
    <MenuBarExtra
      icon={paused ? grey : icon}
      title={paused ? "Paused" : model.title}
      tooltip={paused ? `Wi-Fi Status: ${pausedLabel(readings.at)}` : model.tooltip}
      isLoading={loading}
    >
      {paused && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={pausedLabel(readings.at)}
            icon={{ source: Icon.Pause, tintColor: Color.SecondaryText }}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title={model.headline}
          // The verdict is a plain dot, like in the list: the accent for a problem, grey otherwise.
          icon={{ source: Icon.CircleFilled, tintColor: verdictTint(model.tone) }}
          onAction={() => openMain()}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {/* The VPN first, like the banners above the layers in the main list. */}
        {model.vpn && <MenuBarExtra.Item title="VPN" subtitle={readings.vpn?.name ?? "on"} icon={Icon.Lock} />}
        {model.numbers.map((n, i) => (
          <MenuBarExtra.Item
            key={n.label}
            title={n.label}
            subtitle={n.text}
            // The same layer icons as the main list, in the order a packet travels; color only on a problem.
            icon={{ source: LAYER_ICONS[i], tintColor: accent(n.tone) }}
            onAction={() => openMain({ select: LAYER_ITEMS[i] })}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section title="Last Speed Test">
        <MenuBarExtra.Item
          title={model.speedLine}
          // Tinted only when the test counts for the verdict, like the Speed pane (an old test is neutral).
          icon={{ source: Icon.Gauge, tintColor: accent(speedTone(readings, speed)) }}
          onAction={() => openMain({ select: "speed" })}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section title="Copy">
        {namesAllowed && onWifi(readings) && (
          <MenuBarExtra.Item
            title="Copy Wi-Fi Name"
            icon={Icon.Wifi}
            onAction={() => copyNow("Wi-Fi name", async () => (await readNames(false, false))?.ssid ?? null)}
          />
        )}
        {port && (
          <MenuBarExtra.Item
            title="Copy Local IP"
            icon={Icon.Monitor}
            onAction={() => copyNow("local IP", () => localIpv4(exec, port))}
          />
        )}
        {online && (
          <MenuBarExtra.Item
            title="Copy Public IP"
            icon={Icon.Globe}
            onAction={() => copyNow("public IP", () => publicIpv4(exec))}
          />
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Wi-Fi Status"
          icon={Icon.Wifi}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => openMain()}
        />
        <MenuBarExtra.Item title="Open Wi-Fi Settings" icon={Icon.Gear} onAction={() => open(WIFI_SETTINGS)} />
        <MenuBarExtra.Item
          title="Run Speed Test"
          icon={Icon.Gauge}
          shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
          onAction={() => openMain({ select: "speed", runSpeedTest: true })}
        />
        {/* Reconnect only when traffic goes over Wi-Fi: on a cable it would cut nothing useful. */}
        {onWifi(readings) && (
          <MenuBarExtra.Item
            title={FIX_TITLES["restart-wifi"]}
            icon={Icon.Repeat}
            onAction={() => restartWifi(readings.wifi?.interfaceName ?? null)}
          />
        )}
        <MenuBarExtra.Item
          title="Copy Full Report"
          icon={Icon.Clipboard}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={async () => {
            await Clipboard.copy(
              mainReport(
                buildMainModel(readings, [], () => ""),
                readings,
              ),
            );
            await showHUD("Copied report");
          }}
        />
        {paused ? (
          <MenuBarExtra.Item title="Resume Background Checks" icon={Icon.Play} onAction={() => void togglePause()} />
        ) : (
          <MenuBarExtra.Item title="Pause Background Checks" icon={Icon.Pause} onAction={() => void togglePause()} />
        )}
        <MenuBarExtra.Item title="Configure…" icon={Icon.Gear} onAction={() => openCommandPreferences()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

/** Starts a background speed test when the network changed (router, its address, access point or name). */
async function maybeAutoTest(r: Readings) {
  const { autoSpeedTest } = getPreferenceValues<Preferences>();
  // While disconnected (no router yet, e.g. right after waking) there is nothing to compare: keep the last
  // network's fingerprint, so joining the next one is still noticed.
  if (!r.route.gateway) return;
  const fingerprint = networkFingerprint(r, await loadSalt());
  const previous = await loadFingerprint();
  await saveFingerprint(fingerprint);
  const key = networkKey(r);
  if (!key || previous === null) return;
  const [knownNetworks, runs] = await Promise.all([loadKnownNetworks(), loadAutoRuns()]);
  const known = knownNetworks.includes(key);
  const go = shouldAutoTest({
    setting: (autoSpeedTest ?? "off") as "off" | "new" | "always",
    changed: fingerprintChanged(previous, fingerprint),
    known,
    metered: isMetered(r),
    lastAutoRun: runs[key],
    now: Date.now(),
  });
  if (!go) return;
  await saveAutoRun(key, Date.now());
  await launchCommand({ name: "speed-test-background", type: LaunchType.Background }).catch(() => undefined);
}
