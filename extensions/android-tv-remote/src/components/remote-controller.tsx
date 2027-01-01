import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  Icon,
  Image,
  Keyboard,
  LaunchType,
  List,
  Toast,
  closeMainWindow,
  confirmAlert,
  getPreferenceValues,
  open,
  openCommandPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { CURATED_TV_APPS, resolvePackageDisplayName } from "../core/app-catalog";
import {
  CachedTvStatusSnapshot,
  UnifiedDeviceRecord,
  clearRecentTypedTexts,
  getActiveTvSync,
  getAutoKeyboardOverride,
  getCachedStatusSnapshot,
  getScannedAppsForTv,
  listPairedTvs,
  listRecentTypedTexts,
  recordRecentTypedText,
  resolveActiveTv,
  setActiveTv,
  setAutoKeyboardOverride,
  setCachedStatusSnapshot,
} from "../core/device-registry";
import { isLocalNetworkPermissionError } from "../core/discovery";
import {
  connectResilientRemote,
  deliverSmartTextToTv,
  dispatchQuickRemoteAction,
  executeSmartMediaAction,
  executeSmartSystemAction,
  fetchRichTvStatus,
  formatDuration,
  launchScannedTvApp,
  launchTvApp,
  openUrlOrMediaOnTv,
  seekTvMediaRelative,
  setTvVolumePercent,
} from "../core/router";
import { safeLaunchCommand } from "../core/safe-launch";
import { getActiveBrowserMediaTab, pauseBrowserTab } from "../macos/browser-bridge";
import { ScannedTvApp } from "../protocols/adb/adb-scanner";
import { RemoteActionName } from "../protocols/remote-v2/keycodes";
import {
  AtvRemoteClient,
  CertMismatchError,
  LiveTvRemoteState,
  PairingRevokedError,
} from "../protocols/remote-v2/remote-client";
import { renderMediaDeckHudMarkdown, renderTouchpadHudMarkdown } from "../ui/touchpad-hud";

const LOCAL_NETWORK_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork";

const ACTION_LABELS: Partial<Record<RemoteActionName, string>> = {
  up: "▲ Up",
  down: "▼ Down",
  left: "◀ Left",
  right: "Right ▶",
  select: "● OK",
  long_select: "● Hold OK",
  back: "↩ Back",
  home: "⌂ Home",
  long_home: "⚙ Quick Panel",
  menu: "☰ TV Menu",
  app_switch: "⊞ Recents",
  all_apps: "▦ All Apps",
  play_pause: "⏯ Play / Pause",
  stop: "⏹ Stop",
  next: "⏭ Next",
  previous: "⏮ Previous",
  rewind: "⏪ Rewind",
  fast_forward: "⏩ Fast-Fwd",
  volume_up: "🔊 Vol +",
  volume_down: "🔉 Vol −",
  mute: "🔇 Mute",
  captions: "CC Subtitles",
  audio_track: "🔊 Audio Track",
  tv_input: "HDMI Input",
  hdmi_1: "HDMI 1",
  hdmi_2: "HDMI 2",
  hdmi_3: "HDMI 3",
  hdmi_4: "HDMI 4",
  settings: "⚙ Settings",
  search: "🔍 TV Search",
  voice_assist: "🎙 Voice",
  backspace: "⌫ Backspace",
  wakeup: "⚡ Wake",
  sleep: "☾ Sleep",
  power_toggle: "⏻ Power",
};

export interface RemoteControllerViewProps {
  initialMode?: "remote" | "media";
}

export function RemoteControllerView({ initialMode = "remote" }: RemoteControllerViewProps) {
  const prefs = getPreferenceValues<Preferences>();

  const initialCachedTv = getActiveTvSync();
  const initialSnap = initialCachedTv ? getCachedStatusSnapshot(initialCachedTv.id) : undefined;

  const [activeTv, setActiveTvState] = useState<UnifiedDeviceRecord | undefined>();
  const [allTvs, setAllTvs] = useState<UnifiedDeviceRecord[]>([]);
  const [scannedApps, setScannedApps] = useState<ScannedTvApp[]>([]);
  const { data: recentTexts = [], revalidate: revalidateRecentTexts } = usePromise(listRecentTypedTexts, []);
  const [autoKeyboardMode, setAutoKeyboardMode] = useState<boolean>(Boolean(prefs.autoKeyboardMode));
  const [loadingInit, setLoadingInit] = useState(true);
  const [reconnecting, setReconnecting] = useState(Boolean(initialCachedTv));
  const [connectionError, setConnectionError] = useState<string | undefined>();
  const [liveState, setLiveState] = useState<LiveTvRemoteState | undefined>();
  const [castSnap, setCastSnap] = useState<CachedTvStatusSnapshot | undefined>(initialSnap);

  const [mode, setMode] = useState<"remote" | "media" | "search">(initialMode);
  const [searchText, setSearchText] = useState("");
  const [lastAction, setLastAction] = useState<RemoteActionName | null>(null);
  const [lastActionLabel, setLastActionLabel] = useState<string | null>(null);

  const clientRef = useRef<AtvRemoteClient | null>(null);
  const connectedTvIdRef = useRef<string | null>(null);
  const flashTimerRef = useRef<NodeJS.Timeout | null>(null);
  const liveSyncTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastDeckModeRef = useRef<"remote" | "media">(initialMode);
  const autoOpenedSearchRef = useRef(false);
  const prevImeActiveRef = useRef(false);
  const prevTvIdRef = useRef<string | undefined>(undefined);
  const prevFieldCounterRef = useRef<number>(0);
  const suppressNextLiveSyncRef = useRef(false);
  const lastSentLiveTextRef = useRef("");
  const mountedRef = useRef(true);
  const connectAttemptIdRef = useRef(0);
  const pendingConnectRef = useRef<{ tvId: string; attemptId: number; promise: Promise<AtvRemoteClient> } | null>(null);

  const switchDeckMode = useCallback((nextMode: "remote" | "media" | "search", opts?: { autoOpened?: boolean }) => {
    if (liveSyncTimerRef.current) {
      clearTimeout(liveSyncTimerRef.current);
      liveSyncTimerRef.current = null;
    }
    suppressNextLiveSyncRef.current = true;
    lastSentLiveTextRef.current = "";
    autoOpenedSearchRef.current = nextMode === "search" ? Boolean(opts?.autoOpened) : false;
    if (nextMode === "remote" || nextMode === "media") {
      lastDeckModeRef.current = nextMode;
    }
    setSearchText("");
    setMode(nextMode);
  }, []);

  /**
   * Race-safe, deduplicated connection routine with zero reactive state dependencies so startup never self-cancels:
   * - Rapid keypresses targeting the SAME `tv.id` while connecting share the single in-flight promise.
   * - Switching rooms (`tv.id` changes) or passing `forceReconnect = true` advances `connectAttemptIdRef`
   *   and disconnects any stale in-flight client.
   */
  const ensureConnectedClient = useCallback(
    (tv: UnifiedDeviceRecord, forceReconnect = false): Promise<AtvRemoteClient> => {
      if (!forceReconnect && clientRef.current && clientRef.current.isConnected && connectedTvIdRef.current === tv.id) {
        return Promise.resolve(clientRef.current);
      }

      if (!forceReconnect && pendingConnectRef.current && pendingConnectRef.current.tvId === tv.id) {
        return pendingConnectRef.current.promise;
      }

      const attemptId = ++connectAttemptIdRef.current;

      clientRef.current?.disconnect();
      clientRef.current = null;
      connectedTvIdRef.current = null;
      if (mountedRef.current) {
        setLiveState(undefined);
        setCastSnap(getCachedStatusSnapshot(tv.id));
        setScannedApps([]);
        setReconnecting(true);
        setConnectionError(undefined);
      }

      getScannedAppsForTv(tv.id)
        .then((apps) => {
          if (mountedRef.current && attemptId === connectAttemptIdRef.current) {
            setScannedApps(apps);
          }
        })
        .catch(() => undefined);

      fetchRichTvStatus(tv)
        .then(({ snapshot }) => {
          if (mountedRef.current && attemptId === connectAttemptIdRef.current) {
            setCastSnap((prev) => {
              const st = clientRef.current?.state;
              if (st?.volumeMax && st.volumeMax > 0 && st.volumeLevel !== undefined) {
                return {
                  ...snapshot,
                  volumePercent: Math.round((st.volumeLevel / st.volumeMax) * 100),
                  volumeMuted: st.volumeMuted ?? prev?.volumeMuted ?? snapshot.volumeMuted,
                };
              }
              return snapshot;
            });
          }
        })
        .catch(() => undefined);

      const promise = (async () => {
        try {
          const { client, updatedTv } = await connectResilientRemote(tv, 1300);

          if (!mountedRef.current || attemptId !== connectAttemptIdRef.current) {
            client.disconnect();
            throw new Error("Connection superseded by a newer TV selection.");
          }

          clientRef.current = client;
          connectedTvIdRef.current = updatedTv.id;
          setActiveTvState(updatedTv);
          setLiveState({ ...client.state });
          setReconnecting(false);

          client.on("state", (next: LiveTvRemoteState) => {
            if (!mountedRef.current || clientRef.current !== client) return;
            setLiveState(next);
            const volPct =
              next.volumeMax && next.volumeLevel !== undefined
                ? Math.round((next.volumeLevel / next.volumeMax) * 100)
                : undefined;
            setCastSnap((prev) => {
              const nextSnap: CachedTvStatusSnapshot = {
                tvId: updatedTv.id,
                updatedAt: Date.now(),
                online: next.connected,
                poweredOn: next.poweredOn,
                volumePercent: volPct ?? prev?.volumePercent,
                volumeMuted: next.volumeMuted ?? prev?.volumeMuted,
                appName: next.currentAppLabel ?? resolvePackageDisplayName(next.currentAppPackage) ?? prev?.appName,
                mediaTitle: prev?.mediaTitle,
                mediaSubtitle: prev?.mediaSubtitle,
                playerState: prev?.playerState,
                currentTimeSeconds: prev?.currentTimeSeconds,
                durationSeconds: prev?.durationSeconds,
              };
              setCachedStatusSnapshot(nextSnap);
              return nextSnap;
            });
          });

          client.on("disconnect", () => {
            if (!mountedRef.current || clientRef.current !== client) return;
            connectedTvIdRef.current = null;
            setLiveState((prev) => (prev ? { ...prev, connected: false } : prev));
          });

          return client;
        } catch (err) {
          if (mountedRef.current && attemptId === connectAttemptIdRef.current) {
            setReconnecting(false);
            const msg = err instanceof Error ? err.message : String(err);
            setConnectionError(msg);
          }
          throw err;
        } finally {
          if (pendingConnectRef.current?.attemptId === attemptId) {
            pendingConnectRef.current = null;
          }
        }
      })();

      pendingConnectRef.current = { tvId: tv.id, attemptId, promise };
      return promise;
    },
    []
  );

  const connectToTv = useCallback(
    async (tv: UnifiedDeviceRecord, forceReconnect = false) => {
      try {
        await ensureConnectedClient(tv, forceReconnect);
      } catch (err) {
        if (err instanceof PairingRevokedError) {
          await showFailureToast(err, { title: "TV Pairing Expired" });
        }
      }
    },
    [ensureConnectedClient]
  );

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      const [tv, list, autoOverride] = await Promise.all([
        resolveActiveTv(),
        listPairedTvs(),
        getAutoKeyboardOverride(),
      ]);
      if (!mountedRef.current) return;
      setAllTvs(list);
      setActiveTvState(tv);
      if (autoOverride !== undefined) {
        setAutoKeyboardMode(autoOverride);
      }
      setLoadingInit(false);
      if (tv) {
        await connectToTv(tv);
      } else {
        setReconnecting(false);
      }
    })();

    return () => {
      mountedRef.current = false;
      connectAttemptIdRef.current++;
      pendingConnectRef.current = null;
      connectedTvIdRef.current = null;
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (liveSyncTimerRef.current) clearTimeout(liveSyncTimerRef.current);
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [connectToTv]);

  // Periodically refresh Cast Now Playing telemetry while viewing the Media Deck
  useEffect(() => {
    if (mode !== "media" || !activeTv) return;
    let cancelled = false;
    const refreshCast = async () => {
      try {
        const { snapshot } = await fetchRichTvStatus(activeTv);
        if (!cancelled && mountedRef.current) {
          setCastSnap((prev) => {
            const st = clientRef.current?.state;
            if (st?.volumeMax && st.volumeMax > 0 && st.volumeLevel !== undefined) {
              return {
                ...snapshot,
                volumePercent: Math.round((st.volumeLevel / st.volumeMax) * 100),
                volumeMuted: st.volumeMuted ?? prev?.volumeMuted ?? snapshot.volumeMuted,
              };
            }
            return snapshot;
          });
        }
      } catch {
        // Ignore transient poll misses
      }
    };
    const timer = setInterval(refreshCast, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeTv, mode]);

  // Optional Auto Keyboard Mode: auto-open Typing Mode when Gboard opens on TV and return when it closes
  useEffect(() => {
    const imeNow = Boolean(liveState?.imeActive);
    const wasIme = prevImeActiveRef.current;
    prevImeActiveRef.current = imeNow;

    if (!autoKeyboardMode) return;

    if (imeNow && !wasIme && (mode === "remote" || mode === "media")) {
      switchDeckMode("search", { autoOpened: true });
    } else if (!imeNow && wasIme && mode === "search" && autoOpenedSearchRef.current) {
      switchDeckMode(lastDeckModeRef.current);
    }
  }, [autoKeyboardMode, liveState?.imeActive, mode, switchDeckMode]);

  // Reset typing draft & pending live IME sync if active TV or focused TV text field changes
  useEffect(() => {
    const currentTvId = activeTv?.id;
    const prevTvId = prevTvIdRef.current;
    prevTvIdRef.current = currentTvId;

    const currentField = liveState?.fieldCounter ?? 0;
    const prevField = prevFieldCounterRef.current;
    prevFieldCounterRef.current = currentField;

    const tvChanged = Boolean(prevTvId && currentTvId !== prevTvId);
    const fieldChanged = prevField > 0 && currentField > 0 && currentField !== prevField;

    if (tvChanged || fieldChanged) {
      if (liveSyncTimerRef.current) {
        clearTimeout(liveSyncTimerRef.current);
        liveSyncTimerRef.current = null;
      }
      suppressNextLiveSyncRef.current = true;
      lastSentLiveTextRef.current = "";
      setSearchText("");
    }
  }, [activeTv?.id, liveState?.fieldCounter]);

  // Live 140ms debounced IME text sync when TV keyboard is focused in Typing/Search mode
  useEffect(() => {
    if (liveSyncTimerRef.current) {
      clearTimeout(liveSyncTimerRef.current);
      liveSyncTimerRef.current = null;
    }

    if (suppressNextLiveSyncRef.current) {
      suppressNextLiveSyncRef.current = false;
      return;
    }

    if (
      mode !== "search" ||
      !activeTv ||
      !liveState?.imeActive ||
      (liveState?.fieldCounter ?? 0) <= 0 ||
      searchText === lastSentLiveTextRef.current
    ) {
      return;
    }

    // Only auto-sync non-empty text (or clear if text was already live-synced earlier)
    if (searchText.length === 0 && lastSentLiveTextRef.current.length === 0) {
      return;
    }

    const expectedTvId = activeTv.id;
    const expectedFieldCounter = liveState.fieldCounter;

    liveSyncTimerRef.current = setTimeout(async () => {
      try {
        const client = clientRef.current;
        if (
          connectedTvIdRef.current !== expectedTvId ||
          !client ||
          !client.isConnected ||
          !client.state.imeActive ||
          client.state.fieldCounter !== expectedFieldCounter
        ) {
          return;
        }
        await client.sendText(searchText, "replace");
        lastSentLiveTextRef.current = searchText;
      } catch {
        // Silent best-effort during live keystrokes; manual Enter submit reports errors
      }
    }, 140);

    return () => {
      if (liveSyncTimerRef.current) {
        clearTimeout(liveSyncTimerRef.current);
        liveSyncTimerRef.current = null;
      }
    };
  }, [activeTv, liveState?.imeActive, liveState?.fieldCounter, mode, searchText]);

  const flashHudFeedback = useCallback((action: RemoteActionName, overrideLabel?: string) => {
    setLastAction(action);
    setLastActionLabel(overrideLabel ?? ACTION_LABELS[action] ?? action);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setLastAction(null);
      setLastActionLabel(null);
    }, 240);
  }, []);

  const sendKey = useCallback(
    async (action: RemoteActionName) => {
      if (!activeTv) return;

      if (action === "wakeup") {
        const toast = await showToast({ style: Toast.Style.Animated, title: `Waking ${activeTv.name}…` });
        try {
          await dispatchQuickRemoteAction("wakeup", activeTv);
          flashHudFeedback("wakeup");
          toast.style = Toast.Style.Success;
          toast.title = `${activeTv.name} is awake`;
          await connectToTv(activeTv);
        } catch (err) {
          await showFailureToast(err, { title: "Wake failed" });
        }
        return;
      }

      try {
        const client =
          clientRef.current && clientRef.current.isConnected
            ? clientRef.current
            : await ensureConnectedClient(activeTv);

        if (
          action === "sleep" ||
          action === "settings" ||
          action === "tv_input" ||
          action === "hdmi_1" ||
          action === "hdmi_2" ||
          action === "hdmi_3" ||
          action === "hdmi_4"
        ) {
          await executeSmartSystemAction(action, activeTv, client);
        } else {
          await client.sendAction(action);
        }

        // Update visual HUD & local telemetry ONLY after the socket frame write succeeded!
        flashHudFeedback(action);

        if (action === "sleep" || action === "power_toggle") {
          setLiveState((prev) => (prev ? { ...prev, poweredOn: false } : prev));
          setCastSnap((prev) => (prev ? { ...prev, poweredOn: false } : prev));
        } else if (action === "mute") {
          setCastSnap((prev) => (prev ? { ...prev, volumeMuted: !prev.volumeMuted } : prev));
          setLiveState((prev) => (prev ? { ...prev, volumeMuted: !prev.volumeMuted } : prev));
        } else if (action === "volume_up") {
          if (liveState?.volumeMax && liveState.volumeMax > 0 && liveState.volumeLevel !== undefined) {
            const maxVol = liveState.volumeMax;
            const nextLevel = Math.min(maxVol, liveState.volumeLevel + 1);
            const nextPct = Math.round((nextLevel / maxVol) * 100);
            setLiveState((prev) => (prev ? { ...prev, volumeMuted: false, volumeLevel: nextLevel } : prev));
            setCastSnap((prev) => (prev ? { ...prev, volumeMuted: false, volumePercent: nextPct } : prev));
          } else {
            setCastSnap((prev) => (prev ? { ...prev, volumeMuted: false } : prev));
          }
        } else if (action === "volume_down") {
          if (liveState?.volumeMax && liveState.volumeMax > 0 && liveState.volumeLevel !== undefined) {
            const maxVol = liveState.volumeMax;
            const nextLevel = Math.max(0, liveState.volumeLevel - 1);
            const nextPct = Math.round((nextLevel / maxVol) * 100);
            setLiveState((prev) => (prev ? { ...prev, volumeLevel: nextLevel } : prev));
            setCastSnap((prev) => (prev ? { ...prev, volumePercent: nextPct } : prev));
          }
        } else if (action === "play_pause") {
          setCastSnap((prev) =>
            prev ? { ...prev, playerState: prev.playerState === "PLAYING" ? "PAUSED" : "PLAYING" } : prev
          );
        } else if (action === "stop") {
          setCastSnap((prev) => (prev ? { ...prev, playerState: "IDLE" } : prev));
        }
      } catch (err) {
        await showFailureToast(err, { title: "Remote command failed" });
      }
    },
    [activeTv, connectToTv, ensureConnectedClient, flashHudFeedback, liveState?.volumeLevel, liveState?.volumeMax]
  );

  const handleSeekRelative = useCallback(
    async (deltaSeconds: number) => {
      if (!activeTv) return;
      try {
        const res = await seekTvMediaRelative(deltaSeconds, activeTv);
        flashHudFeedback(deltaSeconds < 0 ? "rewind" : "fast_forward", deltaSeconds < 0 ? "⏪ -15s" : "⏩ +15s");
        if (res.usedCastSeek && typeof res.currentTimeSeconds === "number") {
          setCastSnap((prev) => (prev ? { ...prev, currentTimeSeconds: res.currentTimeSeconds } : prev));
        }
      } catch (err) {
        await showFailureToast(err, { title: "Seek failed" });
      }
    },
    [activeTv, flashHudFeedback]
  );

  const handleVolumePreset = useCallback(
    async (percent: number) => {
      if (!activeTv) return;
      try {
        const res = await setTvVolumePercent(percent, activeTv, clientRef.current);
        if (res.superseded) return;
        flashHudFeedback("volume_up", `🔊 ${res.percent}%`);
        if (res.volumeLevel !== undefined && res.volumeMax && res.volumeMax > 0) {
          const nextLevel = res.volumeLevel;
          const nextMax = res.volumeMax;
          setLiveState((prev) =>
            prev ? { ...prev, volumeLevel: nextLevel, volumeMax: nextMax, volumeMuted: false } : prev
          );
        }
        setCastSnap((prev) => (prev ? { ...prev, volumePercent: res.percent, volumeMuted: false } : prev));
      } catch (err) {
        await showFailureToast(err, { title: "Volume preset failed" });
      }
    },
    [activeTv, flashHudFeedback]
  );

  const handleSmartMediaAction = useCallback(
    async (action: "captions" | "audio_track" | "stop") => {
      if (!activeTv) return;
      try {
        const res = await executeSmartMediaAction(action, activeTv, clientRef.current);
        flashHudFeedback(action, res.label);
        if (action === "stop") {
          setCastSnap((prev) => (prev ? { ...prev, playerState: "IDLE" } : prev));
        }
        if (res.note) {
          await showToast({
            style: Toast.Style.Success,
            title: res.label,
            message: res.note,
          });
        }
      } catch (err) {
        await showFailureToast(err, { title: "Media action failed" });
      }
    },
    [activeTv, flashHudFeedback]
  );

  const handleBackspaceTv = useCallback(async () => {
    if (!activeTv) return;
    if (liveSyncTimerRef.current) {
      clearTimeout(liveSyncTimerRef.current);
      liveSyncTimerRef.current = null;
    }
    try {
      const client =
        clientRef.current && clientRef.current.isConnected ? clientRef.current : await ensureConnectedClient(activeTv);
      await client.sendAction("backspace");
      flashHudFeedback("backspace");
      if (mode === "search" && searchText.length > 0) {
        const chars = [...searchText];
        chars.pop();
        const nextDraft = chars.join("");
        suppressNextLiveSyncRef.current = true;
        lastSentLiveTextRef.current = nextDraft;
        setSearchText(nextDraft);
      }
    } catch (err) {
      await showFailureToast(err, { title: "Backspace failed" });
    }
  }, [activeTv, ensureConnectedClient, flashHudFeedback, mode, searchText]);

  const handleClearTvField = useCallback(async () => {
    if (!activeTv) return;
    if (liveSyncTimerRef.current) {
      clearTimeout(liveSyncTimerRef.current);
      liveSyncTimerRef.current = null;
    }
    suppressNextLiveSyncRef.current = true;
    lastSentLiveTextRef.current = "";
    setSearchText("");
    try {
      const client =
        clientRef.current && clientRef.current.isConnected ? clientRef.current : await ensureConnectedClient(activeTv);
      if (client.state.imeActive) {
        await client.sendText("", "replace");
      } else {
        await client.sendAction("backspace");
      }
      flashHudFeedback("backspace", "⌫ Cleared Field");
    } catch (err) {
      await showFailureToast(err, { title: "Could not clear TV field" });
    }
  }, [activeTv, ensureConnectedClient, flashHudFeedback]);

  /**
   * Room-safe interactive Power handler (used by `P`, `⌥P`, and the Power list row):
   * - Keeps saved `castSnap` status for display only.
   * - Wakes immediately when the already-connected target client reports live standby.
   * - Otherwise connects to `activeTv` first and inspects THAT target client's own `RemoteStart`
   *   telemetry after connecting: if standby (`confirmedOn === false`), wakes the target TV;
   *   if awake (`confirmedOn === true`), sends `power_toggle`; otherwise sends discrete `sleep`.
   * - If connecting over Remote v2 fails because the TV is in deep sleep (not auth/cert/permission),
   *   falls back to Wake-on-LAN & Cast HDMI-CEC (`sendKey("wakeup")`) so sleeping TVs can always wake.
   */
  const handlePowerAction = useCallback(async () => {
    const targetTv = activeTv;
    if (!targetTv) return;

    const knownStandbyForTarget =
      connectedTvIdRef.current === targetTv.id && Boolean(liveState?.powerStateKnown) && !liveState?.poweredOn;

    if (knownStandbyForTarget) {
      await sendKey("wakeup");
      return;
    }

    let client: AtvRemoteClient;
    try {
      client = await ensureConnectedClient(targetTv);
    } catch (connectErr) {
      const msg = connectErr instanceof Error ? connectErr.message : String(connectErr);
      if (
        connectErr instanceof PairingRevokedError ||
        connectErr instanceof CertMismatchError ||
        isLocalNetworkPermissionError(msg) ||
        msg.includes("superseded")
      ) {
        await showFailureToast(connectErr, { title: "Power command failed" });
        return;
      }
      await sendKey("wakeup");
      return;
    }

    try {
      const confirmedOn = await client.waitForPowerState(450);

      if (confirmedOn === false) {
        // Target TV confirmed live standby — update local state and wake it instead of toggling off/on blindly
        setLiveState({ ...client.state });
        setCastSnap((prev) => (prev && prev.tvId === targetTv.id ? { ...prev, poweredOn: false } : prev));
        await sendKey("wakeup");
        return;
      }

      if (confirmedOn === true) {
        await client.sendAction("power_toggle");
        flashHudFeedback("power_toggle");
      } else {
        await executeSmartSystemAction("sleep", targetTv, client);
        flashHudFeedback("sleep");
      }

      setLiveState((prev) => (prev ? { ...prev, poweredOn: false, powerStateKnown: true } : prev));
      setCastSnap((prev) => (prev && prev.tvId === targetTv.id ? { ...prev, poweredOn: false } : prev));
    } catch (err) {
      await showFailureToast(err, { title: "Power command failed" });
    }
  }, [activeTv, ensureConnectedClient, flashHudFeedback, liveState, sendKey]);

  useEffect(() => {
    if ((mode !== "remote" && mode !== "media") || !searchText) return;

    const rawChar = searchText.slice(-1);
    const ch = rawChar.toLowerCase();
    setSearchText("");

    if (ch === "/") {
      switchDeckMode("search");
      return;
    }

    // Shift+H or Shift+O triggers Long-Press Home (Google TV Quick Settings & Inputs sidebar)
    if (rawChar === "H" || rawChar === "O") {
      sendKey("long_home");
      return;
    }

    // Shift+E triggers Long-Press OK (context menu)
    if (rawChar === "E") {
      sendKey("long_select");
      return;
    }

    if (ch === "p") {
      handlePowerAction();
      return;
    }

    if (mode === "media") {
      if (ch === "j" || ch === "a" || rawChar === ",") {
        handleSeekRelative(-15);
        return;
      }
      if (ch === "l" || ch === "d" || rawChar === ".") {
        handleSeekRelative(15);
        return;
      }
      if (ch === "c") {
        handleSmartMediaAction("captions");
        return;
      }
      if (ch === "t") {
        handleSmartMediaAction("audio_track");
        return;
      }
      if (ch === "x") {
        handleSmartMediaAction("stop");
        return;
      }

      const mediaModeMap: Record<string, RemoteActionName> = {
        " ": "play_pause",
        k: "play_pause",
        "<": "previous",
        w: "previous",
        ">": "next",
        s: "next",
        m: "mute",
        "=": "volume_up",
        "+": "volume_up",
        "]": "volume_up",
        "-": "volume_down",
        "[": "volume_down",
        q: "back",
        b: "back",
        h: "home",
        g: "home",
        e: "select",
        f: "select",
        o: "settings",
        i: "tv_input",
        "1": "hdmi_1",
        "2": "hdmi_2",
        "3": "hdmi_3",
        "4": "hdmi_4",
        r: "app_switch",
        u: "all_apps",
        v: "search",
        z: "menu",
      };
      const matchedMedia = mediaModeMap[rawChar] ?? mediaModeMap[ch];
      if (matchedMedia) {
        sendKey(matchedMedia);
      }
      return;
    }

    if (ch === "c") {
      handleSmartMediaAction("captions");
      return;
    }
    if (ch === "t") {
      handleSmartMediaAction("audio_track");
      return;
    }
    if (ch === "x") {
      handleSmartMediaAction("stop");
      return;
    }

    const wasdMap: Record<string, RemoteActionName> = {
      w: "up",
      s: "down",
      a: "left",
      d: "right",
      e: "select",
      f: "select",
      q: "back",
      h: "home",
      g: "home",
    };
    const hjklMap: Record<string, RemoteActionName> = {
      k: "up",
      j: "down",
      h: "left",
      l: "right",
      e: "select",
      f: "select",
      q: "back",
      g: "home",
    };
    const sharedMap: Record<string, RemoteActionName> = {
      " ": "play_pause",
      b: "back",
      m: "mute",
      "=": "volume_up",
      "+": "volume_up",
      "]": "volume_up",
      "-": "volume_down",
      "[": "volume_down",
      ",": "rewind",
      ".": "fast_forward",
      "<": "previous",
      ">": "next",
      i: "tv_input",
      "1": "hdmi_1",
      "2": "hdmi_2",
      "3": "hdmi_3",
      "4": "hdmi_4",
      o: "settings",
      r: "app_switch",
      u: "all_apps",
      v: "search",
      z: "menu",
    };

    const nav = prefs.keyLayout === "hjkl" ? hjklMap : wasdMap;
    const matched = nav[ch] ?? sharedMap[rawChar] ?? sharedMap[ch];
    if (matched) {
      sendKey(matched);
    }
  }, [
    handlePowerAction,
    handleSeekRelative,
    handleSmartMediaAction,
    mode,
    prefs.keyLayout,
    searchText,
    sendKey,
    switchDeckMode,
  ]);

  const handleSendTextToTv = useCallback(
    async (textPayload: string, pressEnter = false, opts?: { skipHistory?: boolean }) => {
      if (!activeTv) return;
      if (liveSyncTimerRef.current) {
        clearTimeout(liveSyncTimerRef.current);
        liveSyncTimerRef.current = null;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending text to TV…" });
      try {
        const res = await deliverSmartTextToTv(textPayload, {
          pressEnter,
          existingClient: clientRef.current,
          targetTv: activeTv,
        });
        if (!opts?.skipHistory) {
          await recordRecentTypedText(textPayload);
          await revalidateRecentTexts();
        }
        switchDeckMode(lastDeckModeRef.current);
        toast.style = Toast.Style.Success;
        toast.title = "Sent text to TV";
        toast.message = res.method;
      } catch (err) {
        await showFailureToast(err, { title: "Failed to send text" });
      }
    },
    [activeTv, revalidateRecentTexts, switchDeckMode]
  );

  const handlePasteClipboard = useCallback(async () => {
    const clip = await Clipboard.readText();
    if (!clip) {
      await showToast({ style: Toast.Style.Failure, title: "Mac clipboard is empty" });
      return;
    }
    // Never store pasted secrets/passwords in Recent Typed History
    await handleSendTextToTv(clip, false, { skipHistory: true });
  }, [handleSendTextToTv]);

  const handleClearRecentHistory = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Clear Recent Typed History?",
      message: "Remove all saved text queries from local Raycast history?",
      primaryAction: {
        title: "Clear History",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await clearRecentTypedTexts();
    await revalidateRecentTexts();
    await showToast({ style: Toast.Style.Success, title: "Cleared recent typed history" });
  }, [revalidateRecentTexts]);

  const handleToggleAutoKeyboard = useCallback(async () => {
    const next = !autoKeyboardMode;
    setAutoKeyboardMode(next);
    await setAutoKeyboardOverride(next);
    await showToast({
      style: Toast.Style.Success,
      title: next ? "Auto Keyboard Mode Enabled" : "Auto Keyboard Mode Disabled",
      message: next ? "Switches to Typing Mode when TV keyboard opens" : "Use / or ⌘T to open Typing Mode manually",
    });
  }, [autoKeyboardMode]);

  const handleBeamBrowserTab = useCallback(async () => {
    if (!activeTv) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Reading active browser tab…" });
    try {
      const tab = await getActiveBrowserMediaTab();
      toast.title = `Beaming from ${tab.browserName}…`;
      const res = await openUrlOrMediaOnTv(tab.url, {
        forceStartSeconds: tab.currentTimeSeconds,
        directMediaSrc: tab.directMediaSrc,
        mediaTitle: tab.title,
        targetTv: activeTv,
      });
      await pauseBrowserTab(tab).catch(() => undefined);
      await showHUD(res.summary);
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "Browser handoff failed" });
    }
  }, [activeTv]);

  if (!loadingInit && !activeTv) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Monitor}
          title="No Android TV Paired Yet"
          description="Discover your Android TV or Google TV on Wi-Fi and pair with a 6-character PIN."
          actions={
            <ActionPanel>
              <Action
                title="Pair & Manage Android TVs"
                icon={Icon.Key}
                onAction={() => safeLaunchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated })}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const displayTvName = activeTv?.name ?? initialCachedTv?.name;
  const displayTvId = activeTv?.id ?? initialCachedTv?.id ?? "";
  const matchingSnap = castSnap?.tvId === displayTvId ? castSnap : undefined;
  const poweredOn = liveState?.powerStateKnown ? liveState.poweredOn : (matchingSnap?.poweredOn ?? true);
  const liveMuted = liveState?.volumeMuted ?? matchingSnap?.volumeMuted;
  const liveVolPct =
    liveState?.volumeMax && liveState.volumeMax > 0 && liveState.volumeLevel !== undefined
      ? Math.round((liveState.volumeLevel / liveState.volumeMax) * 100)
      : matchingSnap?.volumePercent !== undefined &&
          (matchingSnap.playerState !== undefined || matchingSnap.volumePercent < 100)
        ? matchingSnap.volumePercent
        : undefined;
  const volumeStepText =
    liveState?.volumeMax && liveState.volumeMax > 0 && liveState.volumeLevel !== undefined
      ? liveState.volumeMax === 100
        ? `${liveState.volumeLevel}%`
        : `${liveState.volumeLevel}/${liveState.volumeMax} (${liveVolPct}%)`
      : liveVolPct !== undefined
        ? `${liveVolPct}%`
        : undefined;
  const appName =
    liveState?.currentAppLabel ?? resolvePackageDisplayName(liveState?.currentAppPackage) ?? matchingSnap?.appName;
  const isPlaying = matchingSnap?.playerState === "PLAYING";

  const keys =
    prefs.keyLayout === "hjkl"
      ? { up: "K", down: "J", left: "H", right: "L", home: "G" }
      : { up: "W", down: "S", left: "A", right: "D", home: "H" };

  const sharedDetailPane = (
    <List.Item.Detail
      markdown={
        mode === "media"
          ? renderMediaDeckHudMarkdown({
              tvName: displayTvName,
              connected: Boolean(liveState?.connected),
              poweredOn,
              appName,
              mediaTitle: matchingSnap?.mediaTitle,
              mediaSubtitle: matchingSnap?.mediaSubtitle,
              playerState: matchingSnap?.playerState,
              currentTimeSeconds: matchingSnap?.currentTimeSeconds,
              durationSeconds: matchingSnap?.durationSeconds,
              volumePercent: liveVolPct,
              volumeMuted: liveMuted,
              volumeLevel: liveState?.volumeLevel,
              volumeMax: liveState?.volumeMax,
              lastAction,
              lastActionLabel,
            })
          : renderTouchpadHudMarkdown({
              keyLayout: prefs.keyLayout,
              connected: Boolean(liveState?.connected),
              poweredOn,
              isPlaying,
              lastAction,
              lastActionLabel,
              volumePercent: liveVolPct,
              volumeMuted: liveMuted,
              imeActive: liveState?.imeActive,
              imeFieldLabel: liveState?.fieldLabel,
              typingMode: mode === "search",
            })
      }
    />
  );

  const renderGlobalShortcuts = () => (
    <>
      <ActionPanel.Section title="Mode, Volume & Typing Shortcuts">
        <Action
          title={mode === "media" ? "Switch to D-Pad Remote Deck" : "Switch to Media Remote Deck"}
          icon={mode === "media" ? Icon.GameController : Icon.Music}
          shortcut={{ modifiers: ["cmd"], key: "m" }}
          onAction={() => switchDeckMode(mode === "media" ? "remote" : "media")}
        />
        <Action
          title={mode === "search" ? "Back to Instant Remote Keys" : "Search Apps or Type on TV (/)"}
          icon={mode === "search" ? Icon.GameController : Icon.MagnifyingGlass}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => switchDeckMode(mode === "search" ? lastDeckModeRef.current : "search")}
        />
        <Action
          title="Backspace on TV"
          icon={Icon.ArrowLeft}
          shortcut={{ modifiers: ["cmd"], key: "backspace" }}
          onAction={handleBackspaceTv}
        />
        <Action
          title="Clear TV Text Field"
          icon={Icon.Trash}
          shortcut={{ modifiers: ["cmd", "shift"], key: "backspace" }}
          onAction={handleClearTvField}
        />
        <Action
          title={autoKeyboardMode ? "Disable Auto Keyboard Mode" : "Enable Auto Keyboard Mode"}
          icon={Icon.Keyboard}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          onAction={handleToggleAutoKeyboard}
        />
        <Action
          title="Set Volume 15% (Night)"
          icon={Icon.SpeakerLow}
          shortcut={{ modifiers: ["opt"], key: "1" }}
          onAction={() => handleVolumePreset(15)}
        />
        <Action
          title="Set Volume 35% (Normal)"
          icon={Icon.Speaker}
          shortcut={{ modifiers: ["opt"], key: "2" }}
          onAction={() => handleVolumePreset(35)}
        />
        <Action
          title="Set Volume 60% (Movie)"
          icon={Icon.SpeakerHigh}
          shortcut={{ modifiers: ["opt"], key: "3" }}
          onAction={() => handleVolumePreset(60)}
        />
        <Action
          title="Toggle Captions"
          icon={Icon.SpeechBubble}
          shortcut={{ modifiers: ["opt"], key: "c" }}
          onAction={() => handleSmartMediaAction("captions")}
        />
        <Action
          title="Cycle Audio Track"
          icon={Icon.Waveform}
          shortcut={{ modifiers: ["opt"], key: "t" }}
          onAction={() => handleSmartMediaAction("audio_track")}
        />
        <Action
          title="Stop Playback"
          icon={Icon.Stop}
          shortcut={{ modifiers: ["opt"], key: "x" }}
          onAction={() => handleSmartMediaAction("stop")}
        />
        <Action
          title="Previous Track"
          icon={Icon.RewindFilled}
          shortcut={{ modifiers: ["opt"], key: "[" }}
          onAction={() => sendKey("previous")}
        />
        <Action
          title="Next Track"
          icon={Icon.ForwardFilled}
          shortcut={{ modifiers: ["opt"], key: "]" }}
          onAction={() => sendKey("next")}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="Arrow & Modifier Shortcuts">
        <Action
          title="Move up"
          icon={Icon.ChevronUp}
          shortcut={{ modifiers: ["opt"], key: "arrowUp" }}
          onAction={() => sendKey("up")}
        />
        <Action
          title="Move Down"
          icon={Icon.ChevronDown}
          shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
          onAction={() => sendKey("down")}
        />
        <Action
          title="Move Left"
          icon={Icon.ChevronLeft}
          shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
          onAction={() => sendKey("left")}
        />
        <Action
          title="Move Right"
          icon={Icon.ChevronRight}
          shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
          onAction={() => sendKey("right")}
        />
        <Action
          title="Long-Press OK (Context Menu)"
          icon={Icon.Ellipsis}
          shortcut={{ modifiers: ["opt"], key: "return" }}
          onAction={() => sendKey("long_select")}
        />
        <Action
          title="Back"
          icon={Icon.ArrowCounterClockwise}
          shortcut={{ modifiers: ["cmd"], key: "[" }}
          onAction={() => sendKey("back")}
        />
        <Action
          title="Home"
          icon={Icon.House}
          shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
          onAction={() => sendKey("home")}
        />
        <Action
          title="Quick Settings & Inputs Sidebar (Hold Home)"
          icon={Icon.Sidebar}
          shortcut={{ modifiers: ["opt"], key: "h" }}
          onAction={() => sendKey("long_home")}
        />
        <Action
          title="TV Settings"
          icon={Icon.Gear}
          shortcut={{ modifiers: ["opt"], key: "s" }}
          onAction={() => sendKey("settings")}
        />
        <Action
          title="HDMI Input Switcher"
          icon={Icon.Plug}
          shortcut={{ modifiers: ["opt"], key: "i" }}
          onAction={() => sendKey("tv_input")}
        />
        <Action
          title={poweredOn ? "Power Standby" : "Wake TV"}
          icon={Icon.Power}
          shortcut={{ modifiers: ["opt"], key: "p" }}
          onAction={handlePowerAction}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="Quick Workflows & Global Hotkey">
        <Action
          title="Paste Mac Clipboard to TV"
          icon={Icon.Clipboard}
          shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
          onAction={handlePasteClipboard}
        />
        <Action
          title="Send Active Browser Tab to TV"
          icon={Icon.Globe}
          shortcut={{ modifiers: ["cmd"], key: "b" }}
          onAction={handleBeamBrowserTab}
        />
        <Action
          title="Play or Search YouTube on TV…"
          icon={Icon.Video}
          shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}
          onAction={() => safeLaunchCommand({ name: "youtube-queue", type: LaunchType.UserInitiated })}
        />
        <Action
          title="Open Full TV App Launcher…"
          icon={Icon.AppWindowGrid3x3}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => safeLaunchCommand({ name: "apps", type: LaunchType.UserInitiated })}
        />
        <Action
          title="Bind Global macOS Hotkey for Remote…"
          icon={Icon.CommandSymbol}
          shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
          onAction={openCommandPreferences}
        />
        <Action
          title="Reconnect to TV"
          icon={Icon.RotateAntiClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => activeTv && connectToTv(activeTv, true)}
        />
        {connectionError && isLocalNetworkPermissionError(connectionError) && (
          <Action
            title="Open macOS Local Network Settings"
            icon={Icon.ExclamationMark}
            onAction={() => open(LOCAL_NETWORK_SETTINGS_URL)}
          />
        )}
      </ActionPanel.Section>
    </>
  );

  const filterQuery = mode === "search" ? searchText.trim().toLowerCase() : "";
  const matchesFilter = (label: string, extra?: string) => {
    if (!filterQuery) return true;
    return label.toLowerCase().includes(filterQuery) || Boolean(extra?.toLowerCase().includes(filterQuery));
  };

  const nowPlayingSubtitle = matchingSnap?.mediaTitle
    ? `${matchingSnap.mediaTitle}${
        typeof matchingSnap.currentTimeSeconds === "number" && matchingSnap.durationSeconds
          ? ` (${formatDuration(matchingSnap.currentTimeSeconds)} / ${formatDuration(matchingSnap.durationSeconds)})`
          : ""
      }`
    : appName;

  const imeOpenNote =
    liveState?.imeActive && (liveState.fieldCounter ?? 0) > 0
      ? "Live IME Sync Active — typing mirrors directly into TV"
      : `Filter TV apps or type text for ${displayTvName ?? "TV"} (⌘T back)`;

  return (
    <List
      isShowingDetail
      filtering={false}
      isLoading={loadingInit || reconnecting}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={
        mode === "search"
          ? imeOpenNote
          : mode === "media"
            ? `Space Play • , . Seek • < > Track • C CC • T Audio • X Stop • ⌘M D-Pad`
            : `${keys.up}${keys.left}${keys.down}${keys.right} Move • E/↵ OK • Q Back • ${keys.home} Home • ⌘M Media • / Type`
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Input Mode & Room Switcher"
          value={mode === "search" ? "mode:search" : `${mode}:${displayTvId}`}
          onChange={async (val) => {
            if (val === "mode:search") {
              switchDeckMode("search");
            } else if (val.startsWith("remote:")) {
              switchDeckMode("remote");
            } else if (val.startsWith("media:")) {
              switchDeckMode("media");
            } else if (val.startsWith("tv:")) {
              const targetId = val.slice(3);
              if (targetId !== activeTv?.id) {
                if (liveSyncTimerRef.current) {
                  clearTimeout(liveSyncTimerRef.current);
                  liveSyncTimerRef.current = null;
                }
                suppressNextLiveSyncRef.current = true;
                lastSentLiveTextRef.current = "";
                setSearchText("");
                setLiveState(undefined);
                setCastSnap(getCachedStatusSnapshot(targetId));
              }
              const nextTv = await setActiveTv(targetId);
              if (nextTv) {
                setActiveTvState(nextTv);
                await connectToTv(nextTv);
              }
            }
          }}
        >
          <List.Dropdown.Section title="Remote Mode">
            <List.Dropdown.Item
              title="Instant Remote Keys (D-Pad)"
              value={`remote:${displayTvId}`}
              icon={Icon.GameController}
            />
            <List.Dropdown.Item title="Dedicated Media Deck (⌘M)" value={`media:${displayTvId}`} icon={Icon.Music} />
            <List.Dropdown.Item title="Search Apps / Type Text (/)" value="mode:search" icon={Icon.MagnifyingGlass} />
          </List.Dropdown.Section>
          {allTvs.length > 1 && (
            <List.Dropdown.Section title="Active TV">
              {allTvs.map((tv) => (
                <List.Dropdown.Item
                  key={tv.id}
                  title={tv.name}
                  value={`tv:${tv.id}`}
                  icon={tv.id === displayTvId ? Icon.CheckCircle : Icon.Monitor}
                />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {mode === "search" && searchText.trim().length > 0 && (
        <List.Section
          title={
            liveState?.imeActive && (liveState.fieldCounter ?? 0) > 0
              ? `Live TV Keyboard Sync${liveState.fieldLabel ? ` (${liveState.fieldLabel})` : ""}`
              : "Type or Search on TV"
          }
        >
          <List.Item
            id="type-to-tv-live"
            title={`Type "${searchText}" into TV Field`}
            icon={{ source: Icon.Keyboard, tintColor: Color.Purple }}
            accessories={[
              ...(liveState?.imeActive && (liveState.fieldCounter ?? 0) > 0
                ? [{ tag: { value: "Live IME", color: Color.Purple } }]
                : []),
              { tag: { value: "↵ Send", color: Color.Purple } },
            ]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action
                  title="Send Text to TV"
                  icon={Icon.CheckCircle}
                  onAction={() => handleSendTextToTv(searchText, false)}
                />
                <Action
                  title="Send Text & Submit Search (Enter)"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => handleSendTextToTv(searchText, true)}
                />
                <Action
                  title="Search YouTube on TV"
                  icon={Icon.Video}
                  onAction={async () => {
                    try {
                      await openUrlOrMediaOnTv(searchText, { targetTv: activeTv });
                      await closeMainWindow();
                    } catch (err) {
                      await showFailureToast(err, { title: "YouTube search failed" });
                    }
                  }}
                />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {mode === "search" && searchText.trim().length === 0 && recentTexts.length > 0 && (
        <List.Section title="Recent Typed Texts">
          {recentTexts.map((entry, idx) => (
            <List.Item
              key={`${idx}-${entry}`}
              id={`recent-text-${idx}`}
              title={entry}
              icon={{ source: Icon.Clock, tintColor: Color.Purple }}
              accessories={[{ tag: "↵ Submit" }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action
                    title="Send & Submit on TV"
                    icon={Icon.CheckCircle}
                    onAction={() => handleSendTextToTv(entry, true)}
                  />
                  <Action
                    title="Fill Without Submitting"
                    icon={Icon.Keyboard}
                    onAction={() => handleSendTextToTv(entry, false)}
                  />
                  <Action
                    title="Clear Recent Typed History"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={handleClearRecentHistory}
                  />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {mode === "media" && (
        <>
          <List.Section
            title="Now Playing"
            subtitle={
              displayTvName ? `${displayTvName}${nowPlayingSubtitle ? ` • ${nowPlayingSubtitle}` : ""}` : undefined
            }
          >
            <List.Item
              id="media-play"
              title={isPlaying ? "Pause" : "Play / Pause"}
              icon={{ source: isPlaying ? Icon.Pause : Icon.Play, tintColor: Color.Green }}
              accessories={[{ tag: "Space" }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action title="Play / Pause" icon={Icon.Play} onAction={() => sendKey("play_pause")} />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
            <List.Item
              id="media-ff"
              title="Seek Forward (+15s)"
              icon={{ source: Icon.Forward, tintColor: Color.Blue }}
              accessories={[{ tag: "." }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action title="Seek Forward (+15 Sec)" icon={Icon.Forward} onAction={() => handleSeekRelative(15)} />
                  <Action title="Fast Forward Key" icon={Icon.Forward} onAction={() => sendKey("fast_forward")} />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
            <List.Item
              id="media-rw"
              title="Seek Backward (−15s)"
              icon={{ source: Icon.Rewind, tintColor: Color.Blue }}
              accessories={[{ tag: "," }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action title="Seek Backward (−15 Sec)" icon={Icon.Rewind} onAction={() => handleSeekRelative(-15)} />
                  <Action title="Rewind Key" icon={Icon.Rewind} onAction={() => sendKey("rewind")} />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
            <List.Item
              id="media-next"
              title="Next Track / Episode"
              icon={{ source: Icon.ForwardFilled, tintColor: Color.SecondaryText }}
              accessories={[{ tag: ">" }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action title="Next Track" icon={Icon.ForwardFilled} onAction={() => sendKey("next")} />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
            <List.Item
              id="media-prev"
              title="Previous Track / Restart"
              icon={{ source: Icon.RewindFilled, tintColor: Color.SecondaryText }}
              accessories={[{ tag: "<" }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action title="Previous Track" icon={Icon.RewindFilled} onAction={() => sendKey("previous")} />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
          </List.Section>

          <List.Section title="Audio & Subtitles">
            <List.Item
              id="media-volume"
              title="Volume & Mute"
              icon={{
                source: liveMuted ? Icon.SpeakerOff : Icon.SpeakerHigh,
                tintColor: liveMuted ? Color.Red : Color.SecondaryText,
              }}
              accessories={[
                ...(liveMuted ? [{ tag: { value: "Muted", color: Color.Red } }] : []),
                ...(!liveMuted && volumeStepText ? [{ text: volumeStepText }] : []),
                { tag: "M  •  - / =" },
              ]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action title="Toggle Mute" icon={Icon.SpeakerOff} onAction={() => sendKey("mute")} />
                  <Action title="Increase Volume" icon={Icon.SpeakerUp} onAction={() => sendKey("volume_up")} />
                  <Action title="Decrease Volume" icon={Icon.SpeakerDown} onAction={() => sendKey("volume_down")} />
                  <Action
                    title="Set Volume 15% (Night)"
                    icon={Icon.SpeakerLow}
                    onAction={() => handleVolumePreset(15)}
                  />
                  <Action title="Set Volume 35% (Normal)" icon={Icon.Speaker} onAction={() => handleVolumePreset(35)} />
                  <Action
                    title="Set Volume 60% (Movie)"
                    icon={Icon.SpeakerHigh}
                    onAction={() => handleVolumePreset(60)}
                  />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
            <List.Item
              id="media-captions"
              title="Captions & Subtitles"
              icon={{ source: Icon.SpeechBubble, tintColor: Color.SecondaryText }}
              accessories={[{ tag: "C  /  ⌥C" }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action
                    title="Toggle Captions"
                    icon={Icon.SpeechBubble}
                    onAction={() => handleSmartMediaAction("captions")}
                  />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
            <List.Item
              id="media-audio"
              title="Audio Track / Language"
              icon={{ source: Icon.Waveform, tintColor: Color.SecondaryText }}
              accessories={[{ tag: "T  /  ⌥T" }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action
                    title="Cycle Audio Track"
                    icon={Icon.Waveform}
                    onAction={() => handleSmartMediaAction("audio_track")}
                  />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
            <List.Item
              id="media-stop"
              title="Stop Playback"
              icon={{ source: Icon.Stop, tintColor: Color.Red }}
              accessories={[{ tag: "X  /  ⌥X" }]}
              detail={sharedDetailPane}
              actions={
                <ActionPanel>
                  <Action title="Stop Playback" icon={Icon.Stop} onAction={() => handleSmartMediaAction("stop")} />
                  {renderGlobalShortcuts()}
                </ActionPanel>
              }
            />
          </List.Section>
        </>
      )}

      <List.Section
        title="Controls"
        subtitle={mode !== "media" && displayTvName ? `${displayTvName}${appName ? ` • ${appName}` : ""}` : undefined}
      >
        {mode === "media" && (
          <List.Item
            id="media-switch-dpad"
            title="Switch to D-Pad Remote"
            icon={{ source: Icon.GameController, tintColor: Color.Blue }}
            accessories={[{ tag: "⌘M" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action
                  title="Switch to D-Pad Remote Deck"
                  icon={Icon.GameController}
                  onAction={() => switchDeckMode("remote")}
                />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {mode !== "media" && matchesFilter("Select OK Click Enter") && (
          <List.Item
            id="cmd-select"
            title="Select / OK"
            icon={{ source: Icon.CircleFilled, tintColor: Color.Blue }}
            accessories={[{ tag: "E  /  ↵" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Select (OK)" icon={Icon.CircleFilled} onAction={() => sendKey("select")} />
                <Action
                  title="Long-Press OK (Context Menu)"
                  icon={Icon.Ellipsis}
                  onAction={() => sendKey("long_select")}
                />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {mode !== "media" && matchesFilter("Play Pause Media Resume") && (
          <List.Item
            id="cmd-play"
            title={isPlaying ? "Pause" : "Play / Pause"}
            icon={{ source: isPlaying ? Icon.Pause : Icon.Play, tintColor: Color.Green }}
            accessories={[{ tag: "Space" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Play / Pause" icon={Icon.Play} onAction={() => sendKey("play_pause")} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("Back Return Previous") && (
          <List.Item
            id="cmd-back"
            title="Back"
            icon={{ source: Icon.ArrowCounterClockwise, tintColor: Color.SecondaryText }}
            accessories={[{ tag: "Q  /  B" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Back" icon={Icon.ArrowCounterClockwise} onAction={() => sendKey("back")} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("Home Launcher Screen") && (
          <List.Item
            id="cmd-home"
            title="Home Screen"
            icon={{ source: Icon.House, tintColor: Color.SecondaryText }}
            accessories={[{ tag: keys.home }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Home Screen" icon={Icon.House} onAction={() => sendKey("home")} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {mode !== "media" && matchesFilter("Mute Unmute Volume Audio Presets 15% 35% 60%") && (
          <List.Item
            id="cmd-mute"
            title={liveMuted ? "Unmute Audio" : "Mute Audio"}
            icon={{
              source: liveMuted ? Icon.SpeakerOff : Icon.SpeakerHigh,
              tintColor: liveMuted ? Color.Red : Color.SecondaryText,
            }}
            accessories={[
              ...(!liveMuted && volumeStepText ? [{ text: volumeStepText }] : []),
              { tag: "M  •  - / =  •  ⌥1/2/3" },
            ]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Toggle Mute" icon={Icon.SpeakerOff} onAction={() => sendKey("mute")} />
                <Action title="Increase Volume" icon={Icon.SpeakerUp} onAction={() => sendKey("volume_up")} />
                <Action title="Decrease Volume" icon={Icon.SpeakerDown} onAction={() => sendKey("volume_down")} />
                <Action title="Set Volume 15% (Night)" icon={Icon.SpeakerLow} onAction={() => handleVolumePreset(15)} />
                <Action title="Set Volume 35% (Normal)" icon={Icon.Speaker} onAction={() => handleVolumePreset(35)} />
                <Action
                  title="Set Volume 60% (Movie)"
                  icon={Icon.SpeakerHigh}
                  onAction={() => handleVolumePreset(60)}
                />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("Paste Clipboard Password Text") && (
          <List.Item
            id="cmd-paste"
            title="Paste Clipboard to TV"
            icon={{ source: Icon.Clipboard, tintColor: Color.Purple }}
            accessories={[{ tag: "⌘⇧V" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Paste Mac Clipboard to TV" icon={Icon.Clipboard} onAction={handlePasteClipboard} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("Send Browser Tab Dia Brave Chrome Arc Safari Video") && (
          <List.Item
            id="cmd-browser"
            title="Beam Browser Tab to TV"
            icon={{ source: Icon.Globe, tintColor: Color.Blue }}
            accessories={[{ tag: "⌘B" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Send Active Browser Tab to TV" icon={Icon.Globe} onAction={handleBeamBrowserTab} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("App Switcher Recents All Apps Search Voice Menu") && (
          <List.Item
            id="cmd-recents"
            title="App Switcher / All Apps / Search"
            icon={{ source: Icon.AppWindowList, tintColor: Color.SecondaryText }}
            accessories={[{ tag: "R  •  U  •  V" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action
                  title="Open App Switcher (Recents)"
                  icon={Icon.AppWindowList}
                  onAction={() => sendKey("app_switch")}
                />
                <Action
                  title="Open All Apps Drawer"
                  icon={Icon.AppWindowGrid3x3}
                  onAction={() => sendKey("all_apps")}
                />
                <Action title="Open TV Search" icon={Icon.MagnifyingGlass} onAction={() => sendKey("search")} />
                <Action
                  title="Trigger TV Voice Assistant"
                  icon={Icon.Microphone}
                  onAction={() => sendKey("voice_assist")}
                />
                <Action title="Open OEM Menu Overlay" icon={Icon.List} onAction={() => sendKey("menu")} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("Settings Options Preferences Wi-Fi Display Audio") && (
          <List.Item
            id="cmd-settings"
            title="TV Settings"
            icon={{ source: Icon.Gear, tintColor: Color.SecondaryText }}
            accessories={[{ tag: "O  /  ⌥S" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Open Quick Settings & Inputs" icon={Icon.Gear} onAction={() => sendKey("settings")} />
                <Action title="Open OEM Menu Overlay" icon={Icon.List} onAction={() => sendKey("menu")} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("HDMI Input Source Port 1 2 3 4") && (
          <List.Item
            id="cmd-input"
            title="HDMI / TV Input"
            icon={{ source: Icon.Plug, tintColor: Color.SecondaryText }}
            accessories={[{ tag: "I  •  1–4" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Open TV Input Switcher" icon={Icon.Plug} onAction={() => sendKey("tv_input")} />
                <Action
                  title="Open Quick Settings & Inputs Sidebar (Hold Home)"
                  icon={Icon.Sidebar}
                  onAction={() => sendKey("long_home")}
                />
                <Action title="Switch to HDMI 1" icon={Icon.Plug} onAction={() => sendKey("hdmi_1")} />
                <Action title="Switch to HDMI 2" icon={Icon.Plug} onAction={() => sendKey("hdmi_2")} />
                <Action title="Switch to HDMI 3" icon={Icon.Plug} onAction={() => sendKey("hdmi_3")} />
                <Action title="Switch to HDMI 4" icon={Icon.Plug} onAction={() => sendKey("hdmi_4")} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("Power Sleep Wake Standby Off On") && (
          <List.Item
            id="cmd-power"
            title={poweredOn ? "Put TV to Sleep" : "Wake TV"}
            icon={{ source: Icon.Power, tintColor: poweredOn ? Color.Orange : Color.Green }}
            accessories={[{ tag: "P  /  ⌥P" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action
                  title={poweredOn ? "Power Standby" : "Wake TV"}
                  icon={Icon.Power}
                  onAction={handlePowerAction}
                />
                <Action title="Wake TV (WoL / Cast CEC)" icon={Icon.Bolt} onAction={() => sendKey("wakeup")} />
                {poweredOn && (
                  <Action title="Send Discrete Sleep Key" icon={Icon.Moon} onAction={() => sendKey("sleep")} />
                )}
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}
      </List.Section>

      <List.Section title={scannedApps.length > 0 ? `Installed on ${displayTvName ?? "TV"}` : "Quick Apps"}>
        {scannedApps.length > 0 ? (
          scannedApps
            .filter((a) => matchesFilter(a.name, a.packageId))
            .map((app) => (
              <List.Item
                key={app.packageId}
                id={`app-${app.packageId}`}
                title={app.name}
                icon={
                  app.iconDataUri || app.iconUrl
                    ? { source: app.iconDataUri ?? app.iconUrl!, mask: Image.Mask.RoundedRectangle }
                    : { source: Icon.AppWindow, tintColor: Color.Blue }
                }
                detail={sharedDetailPane}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Launch ${app.name}`}
                      icon={Icon.Play}
                      onAction={async () => {
                        try {
                          await launchScannedTvApp(app, activeTv);
                          await closeMainWindow();
                        } catch (err) {
                          await showFailureToast(err, { title: `Could not launch ${app.name}` });
                        }
                      }}
                    />
                    {renderGlobalShortcuts()}
                  </ActionPanel>
                }
              />
            ))
        ) : (
          <>
            {matchesFilter("Scan Installed TV Apps Wireless ADB") && (
              <List.Item
                id="cta-scan"
                title="Scan Installed TV Apps…"
                icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Blue }}
                accessories={[{ tag: { value: "Load All TV Apps", color: Color.Blue } }]}
                detail={sharedDetailPane}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open TV App Scanner"
                      icon={Icon.MagnifyingGlass}
                      onAction={() => safeLaunchCommand({ name: "apps", type: LaunchType.UserInitiated })}
                    />
                    {renderGlobalShortcuts()}
                  </ActionPanel>
                }
              />
            )}
            {CURATED_TV_APPS.slice(0, 6)
              .filter((a) => matchesFilter(a.name, a.category))
              .map((app) => (
                <List.Item
                  key={app.id}
                  id={`quick-${app.id}`}
                  title={app.name}
                  icon={{ source: Icon.PlayFilled, tintColor: app.bannerColors[0] }}
                  detail={sharedDetailPane}
                  actions={
                    <ActionPanel>
                      <Action
                        title={`Launch ${app.name}`}
                        icon={Icon.Play}
                        onAction={async () => {
                          try {
                            await launchTvApp(app, activeTv);
                            await closeMainWindow();
                          } catch (err) {
                            await showFailureToast(err, { title: `Could not launch ${app.name}` });
                          }
                        }}
                      />
                      {renderGlobalShortcuts()}
                    </ActionPanel>
                  }
                />
              ))}
          </>
        )}
      </List.Section>
    </List>
  );
}
