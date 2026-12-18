import { environment, getPreferenceValues } from "@raycast/api";
import { executeWithBurstCoalescer } from "../ipc/burst-coalescer";
import {
  ScannedTvApp,
  launchScannedAppViaAdb,
  launchSonyBraviaApp,
  openSettingsViaAdb,
  openUrlViaAdb,
  resolveAdbBinaryPath,
  sendKeyEventViaAdb,
  sendTextViaAdb,
  setSonyBraviaPower,
  setVolumePercentViaAdb,
  switchSonyBraviaHdmi,
  toggleSystemCaptionsViaAdb,
} from "../protocols/adb/adb-scanner";
import { CastNowPlayingStatus, CastV2Client } from "../protocols/cast-v2/cast-client";
import { getOrCreateClientCertificate } from "../protocols/remote-v2/cert-gen";
import { ACTION_TO_KEYCODE, RemoteActionName, RemoteKeyCode } from "../protocols/remote-v2/keycodes";
import { AtvRemoteClient, CertMismatchError } from "../protocols/remote-v2/remote-client";
import {
  isLikelyYouTubeUrl,
  normalizeYouTubeInput,
  withYouTubeStartSeconds,
} from "../protocols/youtube-lounge/lounge-client";
import { TvAppDefinition, findExactApp, resolvePackageDisplayName } from "./app-catalog";
import {
  CachedTvStatusSnapshot,
  UnifiedDeviceRecord,
  getScannedAppsForTv,
  getSonyPsk,
  listCustomApps,
  patchPairedTv,
  resolveActiveTv,
  setCachedStatusSnapshot,
} from "./device-registry";
import { discoverAndroidTvs } from "./discovery";
import { lookupArpLanMac, orchestrateTvWake } from "./wake-engine";

const SMARTTUBE_PACKAGE_CANDIDATES = [
  "com.liskovsoft.smarttubetv.beta",
  "com.liskovsoft.smarttubetv",
  "org.smarttube.stable",
  "org.smarttube.beta",
];

export async function requireActiveTv(): Promise<UnifiedDeviceRecord> {
  const tv = await resolveActiveTv();
  if (!tv) {
    throw new Error("No Android TV paired yet. Run 'Pair & Manage Android TVs' first.");
  }
  return tv;
}

export async function connectResilientRemote(
  tv: UnifiedDeviceRecord,
  timeoutMs = 1100
): Promise<{ client: AtvRemoteClient; updatedTv: UnifiedDeviceRecord }> {
  const clientCert = getOrCreateClientCertificate(environment.supportPath);

  const attempt = async (record: UnifiedDeviceRecord, budget: number) => {
    const remote = new AtvRemoteClient({
      host: record.endpoints.ip,
      port: record.endpoints.remotePort,
      clientCert,
      expectedServerCertSha256: record.remoteServerCertSha256,
      connectTimeoutMs: budget,
    });
    await remote.connect();
    return remote;
  };

  try {
    const client = await attempt(tv, timeoutMs);
    if (!tv.lanMac) {
      lookupArpLanMac(tv.endpoints.ip).then((mac) => {
        if (mac) {
          patchPairedTv(tv.id, (latest) => ({
            ...latest,
            lanMac: mac,
            lastSeenAt: Date.now(),
          })).catch(() => undefined);
        }
      });
    }
    return { client, updatedTv: tv };
  } catch (firstErr) {
    if (tv.btMac || tv.castUuid || firstErr instanceof CertMismatchError) {
      const candidates = await discoverAndroidTvs(1300);
      const match = candidates.find(
        (c) => (tv.btMac && c.btMac === tv.btMac) || (tv.castUuid && c.castUuid === tv.castUuid)
      );
      if (match && match.ip !== tv.endpoints.ip) {
        const lanMac = (await lookupArpLanMac(match.ip)) ?? tv.lanMac;
        const healedCandidate: UnifiedDeviceRecord = {
          ...tv,
          lanMac,
          endpoints: {
            ...tv.endpoints,
            ip: match.ip,
            remotePort: match.remotePort,
            pairingPort: match.pairingPort,
            castPort: match.castPort,
          },
          lastSeenAt: Date.now(),
        };
        // Verify the TV's pinned TLS server certificate FIRST before persisting any mDNS-discovered IP!
        const client = await attempt(healedCandidate, 1400);
        const saved =
          (await patchPairedTv(tv.id, (latest) => ({
            ...latest,
            lanMac: lanMac ?? latest.lanMac,
            endpoints: {
              ...latest.endpoints,
              ip: match.ip,
              remotePort: match.remotePort,
              pairingPort: match.pairingPort,
              castPort: match.castPort,
            },
            lastSeenAt: Date.now(),
          }))) ?? healedCandidate;
        return { client, updatedTv: saved };
      }
    }
    throw firstErr;
  }
}

/**
 * Sets discrete idempotent Mute (`true`) or Unmute (`false`) state on a TV without blind toggling.
 */
export async function setTvMutedState(
  targetTv: UnifiedDeviceRecord,
  desiredMuted: boolean
): Promise<{ tv: UnifiedDeviceRecord; method: string }> {
  const cast = new CastV2Client(targetTv.endpoints.ip, targetTv.endpoints.castPort);
  try {
    await cast.setMuted(desiredMuted);
    return { tv: targetTv, method: "CastV2 Volume Receiver" };
  } catch {
    // Fall back to Remote v2 only when telemetry confirms current mute state
  } finally {
    cast.disconnect();
  }

  const { client, updatedTv } = await connectResilientRemote(targetTv, 1300);
  try {
    await new Promise((r) => setTimeout(r, 80));
    const currentMuted = client.state.volumeMuted;
    if (currentMuted === undefined) {
      throw new Error(
        `${updatedTv.name} did not report its current mute state. Use 'toggle_mute' instead of discrete '${desiredMuted ? "mute" : "unmute"}'.`
      );
    }
    if (currentMuted !== desiredMuted) {
      await client.sendAction("mute");
    }
    return { tv: updatedTv, method: "Remote v2 Verified Mute" };
  } finally {
    client.disconnect();
  }
}

/**
 * Executes `sleep`, `settings`, `tv_input`, or `hdmi_1..4` using the most reliable multi-protocol path
 * across Xiaomi Mi TV, TCL, Hisense, Sony Bravia, Shield, and Google TV devices.
 */
export async function executeSmartSystemAction(
  action: "sleep" | "settings" | "tv_input" | "hdmi_1" | "hdmi_2" | "hdmi_3" | "hdmi_4",
  targetTv: UnifiedDeviceRecord,
  existingClient?: AtvRemoteClient | null
): Promise<void> {
  const prefs = getPreferenceValues<Preferences>();
  const adbPath = resolveAdbBinaryPath(prefs.adbPath);

  if (action === "sleep") {
    const sonyPsk = await getSonyPsk(targetTv.id);
    if (sonyPsk) {
      const ok = await setSonyBraviaPower(targetTv.endpoints.ip, false, sonyPsk);
      if (ok) return;
    }

    if (adbPath && targetTv.endpoints.adbPort) {
      try {
        await sendKeyEventViaAdb(
          adbPath,
          targetTv.endpoints.ip,
          targetTv.endpoints.adbPort,
          RemoteKeyCode.KEYCODE_SLEEP
        );
        return;
      } catch {
        // Fall back to Remote v2 discrete sleep
      }
    }

    let ownClient = false;
    let client = existingClient ?? null;
    if (!client || !client.isConnected) {
      const conn = await connectResilientRemote(targetTv, 1300);
      client = conn.client;
      ownClient = true;
    }
    try {
      const confirmedPoweredOn = await client.waitForPowerState(450);
      if (confirmedPoweredOn === false) {
        return;
      }
      // Strictly send discrete KEYCODE_SLEEP (223) so `sleep` can never toggle a sleeping TV back on
      await client.sendAction("sleep");
    } finally {
      if (ownClient) client.disconnect();
    }
    return;
  }

  if (action === "settings") {
    if (adbPath && targetTv.endpoints.adbPort) {
      try {
        await openSettingsViaAdb(adbPath, targetTv.endpoints.ip, targetTv.endpoints.adbPort);
        return;
      } catch {
        // Fall back to Remote v2
      }
    }

    let ownClient = false;
    let client = existingClient ?? null;
    if (!client || !client.isConnected) {
      const conn = await connectResilientRemote(targetTv, 1300);
      client = conn.client;
      ownClient = true;
    }
    try {
      // Google TV & Xiaomi/TCL firmwares ignore raw KEYCODE_SETTINGS (176) over Remote v2,
      // whereas Long-Press Home (`KEYCODE_HOME` held 650ms) reliably opens Quick Settings & Inputs!
      await client.sendAction("long_home");
    } finally {
      if (ownClient) client.disconnect();
    }
    return;
  }

  // `tv_input` or `hdmi_1`..`hdmi_4`
  const hdmiMatch = action.match(/^hdmi_([1-4])$/);
  if (hdmiMatch) {
    const portNum = parseInt(hdmiMatch[1], 10);
    const sonyPsk = await getSonyPsk(targetTv.id);
    const sonyOk = await switchSonyBraviaHdmi(targetTv.endpoints.ip, portNum, sonyPsk);
    if (sonyOk) return;
  }

  const keyCode = ACTION_TO_KEYCODE[action];
  if (adbPath && targetTv.endpoints.adbPort) {
    try {
      await sendKeyEventViaAdb(adbPath, targetTv.endpoints.ip, targetTv.endpoints.adbPort, keyCode);
      return;
    } catch {
      // Fall back to Remote v2
    }
  }

  let ownClient = false;
  let client = existingClient ?? null;
  if (!client || !client.isConnected) {
    const conn = await connectResilientRemote(targetTv, 1300);
    client = conn.client;
    ownClient = true;
  }
  try {
    await client.sendAction(action);
  } finally {
    if (ownClient) client.disconnect();
  }
}

export async function dispatchQuickRemoteAction(
  action: RemoteActionName,
  targetTv?: UnifiedDeviceRecord
): Promise<{ tv: UnifiedDeviceRecord; coalesced: boolean }> {
  const tv = targetTv ?? (await requireActiveTv());

  if (action === "wakeup") {
    const clientCert = getOrCreateClientCertificate(environment.supportPath);
    const res = await orchestrateTvWake(
      {
        ip: tv.endpoints.ip,
        remotePort: tv.endpoints.remotePort,
        castPort: tv.endpoints.castPort,
        lanMac: tv.lanMac,
        btMac: tv.btMac,
        castUuid: tv.castUuid,
        remoteServerCertSha256: tv.remoteServerCertSha256,
      },
      clientCert
    );
    if (!res.ok) {
      throw new Error(`Could not wake ${tv.name}. Check that Networked Standby / Wake on Cast is enabled on the TV.`);
    }
    let finalTv = tv;
    if (res.updatedIp !== tv.endpoints.ip && tv.remoteServerCertSha256) {
      // Only persist a wake-healed IP if it passed Remote v2 pinned-cert verification
      if (res.methodUsed.includes("Remote Wakeup")) {
        finalTv =
          (await patchPairedTv(tv.id, (latest) => ({
            ...latest,
            endpoints: { ...latest.endpoints, ip: res.updatedIp },
            lastSeenAt: Date.now(),
          }))) ?? tv;
      }
    }
    return { tv: finalTv, coalesced: false };
  }

  if (
    action === "sleep" ||
    action === "settings" ||
    action === "tv_input" ||
    action === "hdmi_1" ||
    action === "hdmi_2" ||
    action === "hdmi_3" ||
    action === "hdmi_4"
  ) {
    await executeSmartSystemAction(action, tv);
    return { tv, coalesced: false };
  }

  let latestTv = tv;
  const { coalescedIntoExisting } = await executeWithBurstCoalescer(tv.id, action, async (runLoop) => {
    const { client, updatedTv } = await connectResilientRemote(tv, 1300);
    latestTv = updatedTv;
    try {
      await runLoop(async (nextAction) => {
        await client.sendAction(nextAction);
      });
    } finally {
      client.disconnect();
    }
  });

  return { tv: latestTv, coalesced: coalescedIntoExisting };
}

/**
 * Multi-path Smart Text & Clipboard Delivery Engine:
 *  1. If TV is on YouTube & user wants to submit a search (`pressEnter`), jumps directly to YouTube search results!
 *  2. If TV has an active Android `EditText` / Gboard (`imeActive && fieldCounter > 0`), uses fixed `RemoteImeBatchEdit(insert=1)`.
 *  3. If Wireless ADB is configured (`tv.endpoints.adbPort`), injects full symbols/case via `adb shell input text`.
 *  4. Otherwise emits lossless paced `RemoteKeyInject` keycodes (rejecting lossy case/symbols with clear guidance).
 */
export async function deliverSmartTextToTv(
  text: string,
  opts: {
    pressEnter?: boolean;
    existingClient?: AtvRemoteClient | null;
    targetTv?: UnifiedDeviceRecord;
  } = {}
): Promise<{ method: string; tv: UnifiedDeviceRecord }> {
  const tv = opts.targetTv ?? (await requireActiveTv());
  const prefs = getPreferenceValues<Preferences>();

  let ownClient = false;
  let client = opts.existingClient ?? null;
  let updatedTv = tv;

  if (!client || !client.isConnected) {
    const conn = await connectResilientRemote(tv, 1400);
    client = conn.client;
    updatedTv = conn.updatedTv;
    ownClient = true;
  }

  try {
    if (ownClient) {
      await new Promise((r) => setTimeout(r, 60));
    }

    // Empty string clears the TV's focused EditText via RemoteImeBatchEdit
    if (text === "") {
      if (client.state.imeActive && client.state.fieldCounter > 0) {
        await client.sendText("", "replace");
        return { method: "Cleared TV Field (IME)", tv: updatedTv };
      }
      throw new Error("Focus a text field on your TV first (so Gboard opens) to clear its contents.");
    }

    const activePkg = client.state.currentAppPackage ?? "";
    const isYouTubeActive = activePkg.includes("youtube") || activePkg.includes("smarttube");

    // 1. Instant YouTube Search bypass (avoids custom non-EditText ABC grid completely!)
    if (opts.pressEnter && isYouTubeActive && !client.state.imeActive) {
      await client.launchAppLink(`https://www.youtube.com/results?search_query=${encodeURIComponent(text.trim())}`);
      return { method: "YouTube Instant Search", tv: updatedTv };
    }

    // 2. Native Android EditText / Gboard Batch Edit (fastest for Wi-Fi passwords, logins, Play Store, Gboard)
    if (client.state.imeActive && client.state.fieldCounter > 0) {
      await client.sendText(text, "replace");
      if (opts.pressEnter) {
        await client.sendKey(RemoteKeyCode.KEYCODE_ENTER);
      }
      return { method: "TV Keyboard Sync (IME)", tv: updatedTv };
    }

    // 3. Wireless ADB `input text` (supports uppercase, symbols, passwords, and custom WebViews!)
    const adbPath = resolveAdbBinaryPath(prefs.adbPath);
    if (adbPath && updatedTv.endpoints.adbPort) {
      try {
        await sendTextViaAdb(adbPath, updatedTv.endpoints.ip, text, updatedTv.endpoints.adbPort, opts.pressEnter);
        return { method: "Wireless ADB Input", tv: updatedTv };
      } catch {
        // Fall through to Remote v2 lossless keycodes if Wireless Debugging is sleeping
      }
    }

    // 4. Paced Remote v2 KeyEvent injection (validates lossless lowercase/digit/punctuation map)
    await client.sendText(text, "replace");
    if (opts.pressEnter) {
      await client.sendKey(RemoteKeyCode.KEYCODE_ENTER);
    }
    return { method: "TV Key Events", tv: updatedTv };
  } finally {
    if (ownClient) {
      client.disconnect();
    }
  }
}

export async function launchScannedTvApp(
  app: ScannedTvApp,
  targetTv?: UnifiedDeviceRecord
): Promise<{ method: string; tv: UnifiedDeviceRecord }> {
  let tv = targetTv ?? (await requireActiveTv());
  const prefs = getPreferenceValues<Preferences>();

  if (app.sonyLaunchUri) {
    const sonyPsk = await getSonyPsk(tv.id);
    const ok = await launchSonyBraviaApp(tv.endpoints.ip, app.sonyLaunchUri, sonyPsk);
    if (ok) {
      return { method: "Sony Bravia Direct Control", tv };
    }
  }

  const adbPath = resolveAdbBinaryPath(prefs.adbPath);
  if (adbPath) {
    try {
      const { connectedPort } = await launchScannedAppViaAdb(adbPath, tv.endpoints.ip, app, tv.endpoints.adbPort);
      if (connectedPort !== tv.endpoints.adbPort) {
        tv =
          (await patchPairedTv(tv.id, (latest) => ({
            ...latest,
            endpoints: { ...latest.endpoints, adbPort: connectedPort },
          }))) ?? tv;
      }
      return { method: "Wireless ADB", tv };
    } catch {
      // Fall through to Zero-ADB Remote v2 / CastV2
    }
  }

  const { client, updatedTv } = await connectResilientRemote(tv, 1400);
  try {
    if (app.appLinkUri) {
      const { rejectedByTv } = await client.launchAppLink(app.appLinkUri);
      if (!rejectedByTv) {
        return { method: "Remote v2 App Link", tv: updatedTv };
      }
    }

    if (app.castAppId) {
      const cast = new CastV2Client(updatedTv.endpoints.ip, updatedTv.endpoints.castPort);
      try {
        await cast.launchApp(app.castAppId, 4000);
        return { method: "Google Cast Receiver", tv: updatedTv };
      } finally {
        cast.disconnect();
      }
    }

    await client.launchAppLink(`market://details?id=${app.packageId}`);
    return { method: "Play Store Open Prompt", tv: updatedTv };
  } finally {
    client.disconnect();
  }
}

export async function launchTvApp(
  app: TvAppDefinition,
  targetTv?: UnifiedDeviceRecord
): Promise<{ method: string; tv: UnifiedDeviceRecord }> {
  const tv = targetTv ?? (await requireActiveTv());

  const scanned = await getScannedAppsForTv(tv.id);
  const matchingScanned = scanned.find(
    (s) => s.packageId === app.packageId || (app.legacyPackageIds && app.legacyPackageIds.includes(s.packageId))
  );
  if (matchingScanned) {
    return launchScannedTvApp(matchingScanned, tv);
  }

  try {
    const { client, updatedTv } = await connectResilientRemote(tv, 1400);
    try {
      const { rejectedByTv } = await client.launchAppLink(app.appLinkUri);
      if (!rejectedByTv) {
        return { method: "Remote v2 App Link", tv: updatedTv };
      }

      if (app.castAppId) {
        const cast = new CastV2Client(updatedTv.endpoints.ip, updatedTv.endpoints.castPort);
        try {
          await cast.launchApp(app.castAppId, 4000);
          return { method: "Google Cast Receiver", tv: updatedTv };
        } finally {
          cast.disconnect();
        }
      }

      await client.launchAppLink(`market://details?id=${app.packageId}`);
      return { method: "Google Play Store Prompt", tv: updatedTv };
    } finally {
      client.disconnect();
    }
  } catch (remoteErr) {
    if (app.castAppId) {
      const cast = new CastV2Client(tv.endpoints.ip, tv.endpoints.castPort);
      try {
        await cast.launchApp(app.castAppId, 4000);
        return { method: "Google Cast Receiver", tv };
      } finally {
        cast.disconnect();
      }
    }
    throw remoteErr;
  }
}

export interface OpenMediaOptions {
  forceStartSeconds?: number;
  directMediaSrc?: string;
  mediaTitle?: string;
  targetTv?: UnifiedDeviceRecord;
}

function normalizeStreamingDeepLink(rawUrl: string): string {
  // Netflix: https://www.netflix.com/watch/80192098 -> https://www.netflix.com/title/80192098?source=30
  const nflxWatch = rawUrl.match(/^https?:\/\/(?:www\.)?netflix\.com\/(?:watch|title)\/(\d+)/i);
  if (nflxWatch?.[1]) {
    return `https://www.netflix.com/title/${nflxWatch[1]}?source=30`;
  }

  // Twitch: https://www.twitch.tv/<channel> -> twitch://stream/<channel>
  const twitchChan = rawUrl.match(/^https?:\/\/(?:www\.|m\.)?twitch\.tv\/([a-zA-Z0-9_]{2,30})\/?(?:\?.*)?$/i);
  if (twitchChan?.[1] && !["directory", "videos", "downloads", "settings"].includes(twitchChan[1].toLowerCase())) {
    return `twitch://stream/${twitchChan[1]}`;
  }

  // Spotify: https://open.spotify.com/track/<id> -> spotify:track:<id>
  const spot = rawUrl.match(
    /^https?:\/\/open\.spotify\.com\/(track|album|playlist|episode|show|artist)\/([a-zA-Z0-9]+)/i
  );
  if (spot?.[1] && spot?.[2]) {
    return `spotify:${spot[1]}:${spot[2]}`;
  }

  return rawUrl;
}

function isDirectStreamFileUrl(url: string): boolean {
  return /\.(mp4|m3u8|webm|mp3|aac|flac|m4a)(\?|#|$)/i.test(url);
}

export async function openUrlOrMediaOnTv(
  rawInput: string,
  opts: OpenMediaOptions = {}
): Promise<{ summary: string; tv: UnifiedDeviceRecord }> {
  const input = rawInput.trim();
  if (!input) {
    throw new Error("Provide a URL, YouTube video, app name, or search query.");
  }

  const tv = opts.targetTv ?? (await requireActiveTv());
  const prefs = getPreferenceValues<Preferences>();

  // 1. Direct Exact App Name / ID match
  if (!input.includes("://") && !input.includes(".")) {
    const [scanned, allCustom] = await Promise.all([getScannedAppsForTv(tv.id), listCustomApps()]);
    const scannedHit = scanned.find(
      (s) => s.name.toLowerCase() === input.toLowerCase() || s.packageId.toLowerCase() === input.toLowerCase()
    );
    if (scannedHit) {
      const res = await launchScannedTvApp(scannedHit, tv);
      return { summary: `Launched ${scannedHit.name} on ${res.tv.name}`, tv: res.tv };
    }

    const matchedApp =
      allCustom.find(
        (a) =>
          a.id === input.toLowerCase() ||
          a.name.toLowerCase() === input.toLowerCase() ||
          a.packageId.toLowerCase() === input.toLowerCase()
      ) ?? findExactApp(input);
    if (matchedApp) {
      const res = await launchTvApp(matchedApp, tv);
      return { summary: `Launched ${matchedApp.name} on ${res.tv.name}`, tv: res.tv };
    }
  }

  // 2. YouTube URLs or plain-text YouTube search queries
  const isUrl = /^https?:\/\//i.test(input) || /^[a-z][a-z0-9+.-]*:\/\//i.test(input);
  if (isLikelyYouTubeUrl(input) || !isUrl) {
    const yt = withYouTubeStartSeconds(normalizeYouTubeInput(input), opts.forceStartSeconds);
    const startSec = yt.startSeconds;
    const adbPath = resolveAdbBinaryPath(prefs.adbPath);

    // SmartTube routing: NEVER fall back to generic YouTube HTTPS / vnd.youtube:// links that launch Official YouTube!
    if (prefs.youtubeClient === "smarttube") {
      const scanned = await getScannedAppsForTv(tv.id);
      const scannedSmartTube = scanned.find(
        (s) => SMARTTUBE_PACKAGE_CANDIDATES.includes(s.packageId) || s.packageId.toLowerCase().includes("smarttube")
      );
      const packagesToTry = scannedSmartTube ? [scannedSmartTube.packageId] : SMARTTUBE_PACKAGE_CANDIDATES;

      if (adbPath && tv.endpoints.adbPort) {
        for (const pkg of packagesToTry) {
          try {
            await openUrlViaAdb(adbPath, tv.endpoints.ip, yt.canonicalHttpsUrl, tv.endpoints.adbPort, pkg);
            const desc =
              yt.kind === "search"
                ? `Searched SmartTube for "${yt.query}" on ${tv.name}`
                : startSec
                  ? `Playing in SmartTube at ${formatDuration(startSec)} on ${tv.name}`
                  : `Opened SmartTube on ${tv.name}`;
            return { summary: desc, tv };
          } catch {
            // Try next SmartTube package variant
          }
        }
      }

      const { client, updatedTv } = await connectResilientRemote(tv, 1400);
      try {
        const smartTubeLaunchUri = yt.canonicalHttpsUrl.replace(
          /^https?:\/\/(?:www\.|music\.)?youtube\.com\//i,
          "smarttube://"
        );
        const { rejectedByTv: smartSchemeRejected } = await client.launchAppLink(smartTubeLaunchUri);
        if (!smartSchemeRejected) {
          return {
            summary:
              yt.kind === "search"
                ? `Searched SmartTube for "${yt.query}" on ${updatedTv.name}`
                : `Opened SmartTube on ${updatedTv.name}`,
            tv: updatedTv,
          };
        }

        const vndLaunchUri = yt.canonicalHttpsUrl.replace(
          /^https?:\/\/(?:www\.|music\.)?youtube\.com\//i,
          "vnd.youtube.launch://"
        );
        const { rejectedByTv: vndLaunchRejected } = await client.launchAppLink(vndLaunchUri);
        if (!vndLaunchRejected) {
          return {
            summary:
              yt.kind === "search"
                ? `Searched SmartTube for "${yt.query}" on ${updatedTv.name}`
                : `Opened SmartTube on ${updatedTv.name}`,
            tv: updatedTv,
          };
        }
      } finally {
        client.disconnect();
      }

      throw new Error(
        "SmartTube did not accept a direct custom URI scheme on this TV, and Official YouTube would intercept generic YouTube links. Pair Wireless ADB in 'Launch TV App → Scan Installed TV Apps' to route links directly into SmartTube, or switch Preferred YouTube App to 'YouTube (Official)'."
      );
    }

    // Official YouTube client: canonical HTTPS AppLink preserves `v`, `list`, and `t=<startSec>`
    const { client, updatedTv } = await connectResilientRemote(tv, 1400);
    try {
      await client.launchAppLink(yt.canonicalHttpsUrl);
      const desc =
        yt.kind === "search"
          ? `Searched YouTube for "${yt.query}" on ${updatedTv.name}`
          : startSec
            ? `Opened YouTube at ${formatDuration(startSec)} on ${updatedTv.name}`
            : `Opened YouTube ${yt.kind} on ${updatedTv.name}`;
      return { summary: desc, tv: updatedTv };
    } finally {
      client.disconnect();
    }
  }

  // 3. Direct Media File / HLS Stream URL -> Chromecast Default Media Receiver (`CC1AD845`)
  const directStream = isDirectStreamFileUrl(input)
    ? input
    : opts.directMediaSrc && isDirectStreamFileUrl(opts.directMediaSrc)
      ? opts.directMediaSrc
      : undefined;

  if (directStream) {
    const cast = new CastV2Client(tv.endpoints.ip, tv.endpoints.castPort);
    try {
      await cast.loadDirectMediaUrl(directStream, {
        title: opts.mediaTitle,
        startSeconds: opts.forceStartSeconds,
      });
      return { summary: `Casting video stream to ${tv.name}`, tv };
    } finally {
      cast.disconnect();
    }
  }

  // 4. Streaming App Deep Links (Netflix, Prime Video, Disney+, Spotify, Twitch, etc.)
  const normalizedLink = normalizeStreamingDeepLink(input);
  const { client, updatedTv } = await connectResilientRemote(tv, 1400);
  try {
    const { rejectedByTv } = await client.launchAppLink(normalizedLink);
    if (!rejectedByTv) {
      let hostLabel = "link";
      try {
        hostLabel = new URL(input).hostname.replace(/^www\./, "");
      } catch {
        // Ignore custom URI scheme
      }
      return { summary: `Opened ${hostLabel} on ${updatedTv.name}`, tv: updatedTv };
    }
  } finally {
    client.disconnect();
  }

  // 5. Optional Wireless ADB fallback for URLs rejected by Remote v2 AppLink
  const adbPath = resolveAdbBinaryPath(prefs.adbPath);
  if (adbPath && updatedTv.endpoints.adbPort) {
    try {
      await openUrlViaAdb(adbPath, updatedTv.endpoints.ip, normalizedLink, updatedTv.endpoints.adbPort);
      return { summary: `Opened URL via ADB on ${updatedTv.name}`, tv: updatedTv };
    } catch {
      // Fall through to descriptive error
    }
  }

  let domain = input;
  try {
    domain = new URL(input).hostname.replace(/^www\./, "");
  } catch {
    // Ignore
  }
  throw new Error(
    `${updatedTv.name} has no TV app registered to open "${domain}". Try a YouTube, Netflix, Prime Video, Disney+, Twitch, Spotify, or direct .mp4/.m3u8 tab (or install a browser on your TV).`
  );
}

export async function fetchRichTvStatus(targetTv?: UnifiedDeviceRecord): Promise<{
  tv: UnifiedDeviceRecord;
  snapshot: CachedTvStatusSnapshot;
  castStatus?: CastNowPlayingStatus;
}> {
  const tv = targetTv ?? (await requireActiveTv());
  const cast = new CastV2Client(tv.endpoints.ip, tv.endpoints.castPort);

  let castStatus: CastNowPlayingStatus | undefined;
  try {
    castStatus = await cast.getStatus(1200);
  } catch {
    // Cast unavailable or TV deep asleep
  } finally {
    cast.disconnect();
  }

  if (castStatus) {
    const snapshot: CachedTvStatusSnapshot = {
      tvId: tv.id,
      updatedAt: Date.now(),
      online: true,
      poweredOn: !castStatus.isStandBy,
      volumePercent: Math.round(castStatus.volumeLevel * 100),
      volumeMuted: castStatus.volumeMuted,
      appName: castStatus.appDisplayName,
      mediaTitle: castStatus.title,
      mediaSubtitle: castStatus.subtitle,
      playerState: castStatus.playerState,
      currentTimeSeconds: castStatus.currentTime,
      durationSeconds: castStatus.duration,
    };
    setCachedStatusSnapshot(snapshot);
    return { tv, snapshot, castStatus };
  }

  try {
    const { client, updatedTv } = await connectResilientRemote(tv, 1100);
    const st = client.state;
    client.disconnect();

    const volPct =
      st.volumeMax && st.volumeLevel !== undefined ? Math.round((st.volumeLevel / st.volumeMax) * 100) : undefined;
    const snapshot: CachedTvStatusSnapshot = {
      tvId: updatedTv.id,
      updatedAt: Date.now(),
      online: true,
      poweredOn: st.poweredOn,
      volumePercent: volPct,
      volumeMuted: st.volumeMuted,
      appName: st.currentAppLabel ?? resolvePackageDisplayName(st.currentAppPackage),
    };
    setCachedStatusSnapshot(snapshot);
    return { tv: updatedTv, snapshot };
  } catch {
    const offlineSnap: CachedTvStatusSnapshot = {
      tvId: tv.id,
      updatedAt: Date.now(),
      online: false,
      poweredOn: false,
    };
    setCachedStatusSnapshot(offlineSnap);
    return { tv, snapshot: offlineSnap };
  }
}

export function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

const activeVolumePresetNonceByTv = new Map<string, number>();
const activeVolumePresetQueueByTv = new Map<string, Promise<unknown>>();

export async function setTvVolumePercent(
  percent: number,
  targetTv?: UnifiedDeviceRecord,
  existingClient?: AtvRemoteClient | null
): Promise<{
  tv: UnifiedDeviceRecord;
  percent: number;
  volumeLevel?: number;
  volumeMax?: number;
  method: string;
  superseded?: boolean;
}> {
  const tv = targetTv ?? (await requireActiveTv());
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const prefs = getPreferenceValues<Preferences>();
  const adbPath = resolveAdbBinaryPath(prefs.adbPath);

  const presetNonce = (activeVolumePresetNonceByTv.get(tv.id) ?? 0) + 1;
  activeVolumePresetNonceByTv.set(tv.id, presetNonce);

  const prevQueue = activeVolumePresetQueueByTv.get(tv.id) ?? Promise.resolve();
  const run = prevQueue
    .catch(() => undefined)
    .then(async () => {
      if (activeVolumePresetNonceByTv.get(tv.id) !== presetNonce) {
        return {
          tv,
          percent: clamped,
          method: "Superseded",
          superseded: true,
        };
      }

      if (adbPath && tv.endpoints.adbPort) {
        try {
          const res = await setVolumePercentViaAdb(adbPath, tv.endpoints.ip, tv.endpoints.adbPort, clamped);
          return {
            tv,
            percent: res.percent,
            volumeLevel: res.level,
            volumeMax: res.max,
            method: "Wireless ADB",
          };
        } catch {
          // Fall through to CastV2 / Remote v2 stepping
        }
      }

      const beforeLevel = existingClient?.isConnected ? existingClient.state.volumeLevel : undefined;
      const knownMax = existingClient?.isConnected ? existingClient.state.volumeMax : undefined;

      const cast = new CastV2Client(tv.endpoints.ip, tv.endpoints.castPort);
      let castSucceeded = false;
      try {
        await cast.setVolume(clamped / 100);
        castSucceeded = true;
      } catch {
        // Fall through to Remote v2 stepping if connected
      } finally {
        cast.disconnect();
      }

      if (existingClient?.isConnected && knownMax && knownMax > 0) {
        const targetStep = Math.max(0, Math.min(knownMax, Math.round((clamped / 100) * knownMax)));

        if (castSucceeded) {
          await new Promise<void>((resolve) => {
            if (
              existingClient.state.volumeLevel === targetStep ||
              activeVolumePresetNonceByTv.get(tv.id) !== presetNonce
            ) {
              resolve();
              return;
            }
            const onVol = () => {
              if (
                existingClient.state.volumeLevel === targetStep ||
                existingClient.state.volumeLevel !== beforeLevel ||
                activeVolumePresetNonceByTv.get(tv.id) !== presetNonce
              ) {
                clearTimeout(timer);
                existingClient.removeListener("volumeState", onVol);
                resolve();
              }
            };
            const timer = setTimeout(() => {
              existingClient.removeListener("volumeState", onVol);
              resolve();
            }, 260);
            existingClient.on("volumeState", onVol);
          });

          if (
            existingClient.state.volumeLevel !== undefined &&
            (existingClient.state.volumeLevel === targetStep || existingClient.state.volumeLevel !== beforeLevel)
          ) {
            return {
              tv,
              percent: Math.round((existingClient.state.volumeLevel / knownMax) * 100),
              volumeLevel: existingClient.state.volumeLevel,
              volumeMax: knownMax,
              method: "Cast Volume",
              superseded: activeVolumePresetNonceByTv.get(tv.id) !== presetNonce,
            };
          }
        }

        if (beforeLevel !== undefined) {
          const steps = Math.min(35, Math.abs(targetStep - beforeLevel));
          const stepAction: RemoteActionName = targetStep > beforeLevel ? "volume_up" : "volume_down";
          for (let i = 0; i < steps; i++) {
            if (activeVolumePresetNonceByTv.get(tv.id) !== presetNonce) {
              const curLevel = existingClient.state.volumeLevel ?? beforeLevel;
              return {
                tv,
                percent: Math.round((curLevel / knownMax) * 100),
                volumeLevel: curLevel,
                volumeMax: knownMax,
                method: "Remote v2 Step",
                superseded: true,
              };
            }
            if (existingClient.state.volumeLevel === targetStep) break;
            await existingClient.sendAction(stepAction);
            if (i < steps - 1) {
              await new Promise((r) => setTimeout(r, 50));
            }
          }
          const finalLevel = existingClient.state.volumeLevel ?? targetStep;
          return {
            tv,
            percent: Math.round((finalLevel / knownMax) * 100),
            volumeLevel: finalLevel,
            volumeMax: knownMax,
            method: "Remote v2 Step",
            superseded: activeVolumePresetNonceByTv.get(tv.id) !== presetNonce,
          };
        }
      }

      if (castSucceeded) {
        return {
          tv,
          percent: clamped,
          method: "Cast Volume",
          superseded: activeVolumePresetNonceByTv.get(tv.id) !== presetNonce,
        };
      }

      throw new Error(
        `Could not set volume on ${tv.name}. Make sure the TV is awake or pair Wireless ADB for direct volume control.`
      );
    });

  activeVolumePresetQueueByTv.set(tv.id, run);
  try {
    return await run;
  } finally {
    if (activeVolumePresetQueueByTv.get(tv.id) === run) {
      activeVolumePresetQueueByTv.delete(tv.id);
    }
  }
}

function isCustomPlayerApp(packageName?: string): boolean {
  const pkg = packageName?.toLowerCase() ?? "";
  if (!pkg) return false;
  return (
    pkg.includes("youtube") ||
    pkg.includes("netflix") ||
    pkg.includes("amazon.avod") ||
    pkg.includes("prime") ||
    pkg.includes("disney") ||
    pkg.includes("hotstar") ||
    pkg.includes("jio") ||
    pkg.includes("hulu") ||
    pkg.includes("wbd") ||
    pkg.includes("max")
  );
}

export async function executeSmartMediaAction(
  action: "captions" | "audio_track" | "stop",
  targetTv?: UnifiedDeviceRecord,
  existingClient?: AtvRemoteClient | null
): Promise<{ method: string; label: string; note?: string }> {
  const tv = targetTv ?? (await requireActiveTv());
  const prefs = getPreferenceValues<Preferences>();
  const adbPath = resolveAdbBinaryPath(prefs.adbPath);

  const cast = new CastV2Client(tv.endpoints.ip, tv.endpoints.castPort);
  try {
    if (action === "captions") {
      const castRes = await cast.toggleCaptions(1000).catch(() => ({ handled: false as const }));
      if (castRes.handled) {
        return {
          method: "Cast Subtitles",
          label: castRes.enabled ? `CC: ${castRes.trackLabel ?? "On"}` : "CC Off",
        };
      }
    } else if (action === "audio_track") {
      const castRes = await cast.cycleAudioTrack(1000).catch(() => ({ handled: false as const }));
      if (castRes.handled) {
        return {
          method: "Cast Audio",
          label: `Audio: ${castRes.trackLabel ?? "Next"}`,
        };
      }
    } else if (action === "stop") {
      const stopped = await cast.controlMedia("STOP").catch(() => false);
      if (stopped) {
        return { method: "Cast Stop", label: "⏹ Stopped" };
      }
    }
  } finally {
    cast.disconnect();
  }

  let ownClient = false;
  let client = existingClient ?? null;
  if (!client || !client.isConnected) {
    const conn = await connectResilientRemote(tv, 1300);
    client = conn.client;
    ownClient = true;
  }

  try {
    await client.sendAction(action);

    if (action === "stop") {
      return { method: "Remote v2 Key", label: "⏹ Stop" };
    }

    const customApp = isCustomPlayerApp(client.state.currentAppPackage);
    if (action === "captions") {
      if (customApp && adbPath && tv.endpoints.adbPort) {
        try {
          const adbRes = await toggleSystemCaptionsViaAdb(adbPath, tv.endpoints.ip, tv.endpoints.adbPort);
          return {
            method: "Android TV Captions",
            label: adbRes.enabled ? "CC On" : "CC Off",
          };
        } catch {
          // Fall through to honest Remote v2 note
        }
      }
      if (customApp) {
        return {
          method: "Remote v2 Key",
          label: "CC Key Sent",
          note: "YouTube/Netflix/Prime often ignore the hardware CC key — toggle CC in the app's on-screen player or pair Wireless ADB.",
        };
      }
      return { method: "Remote v2 Key", label: "CC Subtitles" };
    }

    if (customApp) {
      return {
        method: "Remote v2 Key",
        label: "Audio Key Sent",
        note: "YouTube/Netflix/Prime often ignore the hardware Audio Track key — switch audio inside the app's player menu (or via Cast).",
      };
    }
    return { method: "Remote v2 Key", label: "Audio Track" };
  } finally {
    if (ownClient) {
      client.disconnect();
    }
  }
}

export async function seekTvMediaRelative(
  deltaSeconds: number,
  targetTv?: UnifiedDeviceRecord
): Promise<{ usedCastSeek: boolean; currentTimeSeconds?: number; tv: UnifiedDeviceRecord }> {
  const tv = targetTv ?? (await requireActiveTv());
  const cast = new CastV2Client(tv.endpoints.ip, tv.endpoints.castPort);
  try {
    const status = await cast.getStatus(1000).catch(() => undefined);
    if (status?.transportId && status.mediaSessionId !== undefined && typeof status.currentTime === "number") {
      const unclamped = Math.max(0, Math.round(status.currentTime + deltaSeconds));
      const nextTime =
        typeof status.duration === "number" && status.duration > 0
          ? Math.min(unclamped, Math.floor(status.duration))
          : unclamped;
      const ok = await cast.controlMedia("SEEK", nextTime).catch(() => false);
      if (ok) {
        return { usedCastSeek: true, currentTimeSeconds: nextTime, tv };
      }
    }
  } finally {
    cast.disconnect();
  }

  const fallbackAction: RemoteActionName = deltaSeconds < 0 ? "rewind" : "fast_forward";
  await dispatchQuickRemoteAction(fallbackAction, tv);
  return { usedCastSeek: false, tv };
}
