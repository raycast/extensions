import { environment, getPreferenceValues } from "@raycast/api";
import { executeWithBurstCoalescer } from "../ipc/burst-coalescer";
import {
  ScannedTvApp,
  launchScannedAppViaAdb,
  launchSonyBraviaApp,
  openUrlViaAdb,
  resolveAdbBinaryPath,
  sendTextViaAdb,
} from "../protocols/adb/adb-scanner";
import { CastNowPlayingStatus, CastV2Client } from "../protocols/cast-v2/cast-client";
import { getOrCreateClientCertificate } from "../protocols/remote-v2/cert-gen";
import { RemoteActionName, RemoteKeyCode } from "../protocols/remote-v2/keycodes";
import { AtvRemoteClient, CertMismatchError } from "../protocols/remote-v2/remote-client";
import {
  LoungeQueueAction,
  autoDiscoverYouTubeScreenId,
  dispatchYouTubeQueueAction,
  isLikelyYouTubeUrl,
  normalizeYouTubeInput,
} from "../protocols/youtube-lounge/lounge-client";
import { TvAppDefinition, findAppByNameOrId, resolvePackageDisplayName } from "./app-catalog";
import {
  CachedTvStatusSnapshot,
  UnifiedDeviceRecord,
  getScannedAppsForTv,
  listCustomApps,
  resolveActiveTv,
  setCachedStatusSnapshot,
  upsertPairedTv,
} from "./device-registry";
import { discoverAndroidTvs } from "./discovery";
import { lookupArpLanMac, orchestrateTvWake } from "./wake-engine";

export interface ExtensionPreferences {
  keyLayout: "wasd" | "hjkl";
  youtubeClient: "official" | "smarttube";
  showKeyHud?: boolean;
  adbPath?: string;
}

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
          upsertPairedTv({ ...tv, lanMac: mac, lastSeenAt: Date.now() }, false).catch(() => undefined);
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
        const healed: UnifiedDeviceRecord = {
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
        await upsertPairedTv(healed, false);
        const client = await attempt(healed, 1400);
        return { client, updatedTv: healed };
      }
    }
    throw firstErr;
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
    if (res.updatedIp !== tv.endpoints.ip) {
      await upsertPairedTv({ ...tv, endpoints: { ...tv.endpoints, ip: res.updatedIp } }, false);
    }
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
 *  4. Otherwise emits paced `RemoteKeyInject` keycodes.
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
  const prefs = getPreferenceValues<ExtensionPreferences>();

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
    // Wait 60ms on fresh connections so TV's initial RemoteImeKeyInject / ShowRequest arrives
    if (ownClient) {
      await new Promise((r) => setTimeout(r, 60));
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
        // Fall through to Remote v2 keycodes if Wireless Debugging is sleeping
      }
    }

    // 4. Paced Remote v2 KeyEvent injection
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
  const prefs = getPreferenceValues<ExtensionPreferences>();

  if (app.sonyLaunchUri) {
    const ok = await launchSonyBraviaApp(tv.endpoints.ip, app.sonyLaunchUri, tv.sonyPsk);
    if (ok) {
      return { method: "Sony Bravia Direct Control", tv };
    }
  }

  const adbPath = resolveAdbBinaryPath(prefs.adbPath);
  if (adbPath) {
    try {
      const { connectedPort } = await launchScannedAppViaAdb(adbPath, tv.endpoints.ip, app, tv.endpoints.adbPort);
      if (connectedPort !== tv.endpoints.adbPort) {
        tv = { ...tv, endpoints: { ...tv.endpoints, adbPort: connectedPort } };
        await upsertPairedTv(tv, false);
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
  queueAction?: LoungeQueueAction;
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

  let tv = opts.targetTv ?? (await requireActiveTv());
  const prefs = getPreferenceValues<ExtensionPreferences>();

  // 1. Direct App Name match
  if (!input.includes("://") && !input.includes(".") && !opts.queueAction) {
    const [scanned, allCustom] = await Promise.all([getScannedAppsForTv(tv.id), listCustomApps()]);
    const scannedHit = scanned.find((s) => s.name.toLowerCase() === input.toLowerCase());
    if (scannedHit) {
      const res = await launchScannedTvApp(scannedHit, tv);
      return { summary: `Launched ${scannedHit.name} on ${res.tv.name}`, tv: res.tv };
    }

    const matchedApp = allCustom.find((a) => a.name.toLowerCase() === input.toLowerCase()) ?? findAppByNameOrId(input);
    if (matchedApp && matchedApp.name.toLowerCase() === input.toLowerCase()) {
      const res = await launchTvApp(matchedApp, tv);
      return { summary: `Launched ${matchedApp.name} on ${res.tv.name}`, tv: res.tv };
    }
  }

  // 2. YouTube URLs or plain-text YouTube search queries
  const isUrl = /^https?:\/\//i.test(input) || /^[a-z][a-z0-9+.-]*:\/\//i.test(input);
  if (isLikelyYouTubeUrl(input) || !isUrl) {
    const yt = normalizeYouTubeInput(input);
    const startSec = opts.forceStartSeconds ?? yt.startSeconds;
    const queueMode = opts.queueAction ?? "play_now";

    // Use YouTube Lounge MDX for queue controls OR when exact timestamp seek (`startSec`) is needed!
    // (Android TV's Leanback YouTube intent strips `&t=` on plain AppLink launches, whereas Lounge preserves `currentTime`!)
    if (
      yt.videoId &&
      (queueMode !== "play_now" ||
        (prefs.youtubeClient === "official" && startSec !== undefined && startSec > 0) ||
        Boolean(tv.loungeScreenId))
    ) {
      let screenId = tv.loungeScreenId;
      if (!screenId && prefs.youtubeClient === "official") {
        screenId = await autoDiscoverYouTubeScreenId(tv.endpoints.ip, tv.endpoints.castPort, true);
        if (screenId) {
          tv = { ...tv, loungeScreenId: screenId };
          await upsertPairedTv(tv, false);
        }
      }

      if (screenId) {
        try {
          await dispatchYouTubeQueueAction(screenId, queueMode, yt.videoId, {
            startSeconds: startSec,
            listId: yt.listId,
          });
          const label =
            queueMode === "add_to_queue"
              ? "Added YouTube video to TV queue"
              : queueMode === "play_next"
                ? "Queued YouTube video to Play Next"
                : startSec
                  ? `Playing YouTube video at ${formatDuration(startSec)}`
                  : "Playing YouTube video";
          return { summary: `${label} on ${tv.name}`, tv };
        } catch {
          if (queueMode !== "play_now") {
            throw new Error(
              "Could not reach YouTube TV queue. Open YouTube on the TV or link your 12-digit TV Code in 'YouTube TV Remote & Queue'."
            );
          }
        }
      } else if (queueMode !== "play_now") {
        throw new Error(
          "Link your TV in 'YouTube TV Remote & Queue' (or use Official YouTube) to use Add to Queue / Play Next."
        );
      }
    }

    // Canonical HTTPS AppLink (`https://www.youtube.com/watch?v=<id>`) works reliably across all Google TV / Android TV builds!
    const { client, updatedTv } = await connectResilientRemote(tv, 1400);
    try {
      const targetUri = yt.canonicalHttpsUrl;
      await client.launchAppLink(targetUri);
      const desc =
        yt.kind === "search"
          ? `Searched YouTube for "${yt.query}"`
          : startSec
            ? `Opened YouTube on ${updatedTv.name}`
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
