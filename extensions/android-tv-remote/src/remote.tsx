import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Image,
  Keyboard,
  LaunchType,
  List,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  open,
  openCommandPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { CURATED_TV_APPS, resolvePackageDisplayName } from "./core/app-catalog";
import {
  CachedTvStatusSnapshot,
  UnifiedDeviceRecord,
  getActiveTvSync,
  getCachedStatusSnapshot,
  getScannedAppsForTv,
  listPairedTvs,
  resolveActiveTv,
  setActiveTv,
  setCachedStatusSnapshot,
} from "./core/device-registry";
import { isLocalNetworkPermissionError } from "./core/discovery";
import {
  connectResilientRemote,
  deliverSmartTextToTv,
  dispatchQuickRemoteAction,
  executeSmartSystemAction,
  fetchRichTvStatus,
  launchScannedTvApp,
  launchTvApp,
  openUrlOrMediaOnTv,
} from "./core/router";
import { safeLaunchCommand } from "./core/safe-launch";
import { getActiveBrowserMediaTab, pauseBrowserTab } from "./macos/browser-bridge";
import { ScannedTvApp } from "./protocols/adb/adb-scanner";
import { RemoteActionName } from "./protocols/remote-v2/keycodes";
import {
  AtvRemoteClient,
  CertMismatchError,
  LiveTvRemoteState,
  PairingRevokedError,
} from "./protocols/remote-v2/remote-client";
import { renderTouchpadHudMarkdown } from "./ui/touchpad-hud";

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
  play_pause: "⏯ Play / Pause",
  volume_up: "🔊 Vol +",
  volume_down: "🔉 Vol −",
  mute: "🔇 Mute",
  captions: "CC Subtitles",
  rewind: "⏪ Rewind",
  fast_forward: "⏩ Fast-Fwd",
  tv_input: "HDMI Input",
  hdmi_1: "HDMI 1",
  hdmi_2: "HDMI 2",
  hdmi_3: "HDMI 3",
  hdmi_4: "HDMI 4",
  settings: "⚙ Settings",
  wakeup: "⚡ Wake",
  sleep: "☾ Sleep",
  power_toggle: "⏻ Power",
};

export default function RemoteCommand() {
  const prefs = getPreferenceValues<Preferences>();

  const initialCachedTv = getActiveTvSync();
  const initialSnap = initialCachedTv ? getCachedStatusSnapshot(initialCachedTv.id) : undefined;

  const [activeTv, setActiveTvState] = useState<UnifiedDeviceRecord | undefined>();
  const [allTvs, setAllTvs] = useState<UnifiedDeviceRecord[]>([]);
  const [scannedApps, setScannedApps] = useState<ScannedTvApp[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [reconnecting, setReconnecting] = useState(Boolean(initialCachedTv));
  const [connectionError, setConnectionError] = useState<string | undefined>();
  const [liveState, setLiveState] = useState<LiveTvRemoteState | undefined>();
  const [castSnap, setCastSnap] = useState<CachedTvStatusSnapshot | undefined>(initialSnap);

  const [mode, setMode] = useState<"remote" | "search">("remote");
  const [searchText, setSearchText] = useState("");
  const [lastAction, setLastAction] = useState<RemoteActionName | null>(null);
  const [lastActionLabel, setLastActionLabel] = useState<string | null>(null);

  const clientRef = useRef<AtvRemoteClient | null>(null);
  const connectedTvIdRef = useRef<string | null>(null);
  const flashTimerRef = useRef<NodeJS.Timeout | null>(null);
  const mountedRef = useRef(true);
  const connectAttemptIdRef = useRef(0);
  const pendingConnectRef = useRef<{ tvId: string; attemptId: number; promise: Promise<AtvRemoteClient> } | null>(null);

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
            setCastSnap(snapshot);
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
      const [tv, list] = await Promise.all([resolveActiveTv(), listPairedTvs()]);
      if (!mountedRef.current) return;
      setAllTvs(list);
      setActiveTvState(tv);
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
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [connectToTv]);

  const flashHudFeedback = useCallback((action: RemoteActionName) => {
    setLastAction(action);
    setLastActionLabel(ACTION_LABELS[action] ?? action);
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
          setCastSnap((prev) =>
            prev && prev.volumePercent !== undefined
              ? { ...prev, volumeMuted: false, volumePercent: Math.min(100, prev.volumePercent + 3) }
              : prev
          );
        } else if (action === "volume_down") {
          setCastSnap((prev) =>
            prev && prev.volumePercent !== undefined
              ? { ...prev, volumePercent: Math.max(0, prev.volumePercent - 3) }
              : prev
          );
        } else if (action === "play_pause") {
          setCastSnap((prev) =>
            prev ? { ...prev, playerState: prev.playerState === "PLAYING" ? "PAUSED" : "PLAYING" } : prev
          );
        }
      } catch (err) {
        await showFailureToast(err, { title: "Remote command failed" });
      }
    },
    [activeTv, connectToTv, ensureConnectedClient, flashHudFeedback]
  );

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
    if (mode !== "remote" || !searchText) return;

    const rawChar = searchText.slice(-1);
    const ch = rawChar.toLowerCase();
    setSearchText("");

    if (ch === "/") {
      setMode("search");
      return;
    }

    // Shift+H or Shift+O triggers Long-Press Home (Google TV Quick Settings & Inputs sidebar)
    if (rawChar === "H" || rawChar === "O") {
      sendKey("long_home");
      return;
    }

    if (ch === "p") {
      handlePowerAction();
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
      c: "captions",
      i: "tv_input",
      "1": "hdmi_1",
      "2": "hdmi_2",
      "3": "hdmi_3",
      "4": "hdmi_4",
      o: "settings",
    };

    const nav = prefs.keyLayout === "hjkl" ? hjklMap : wasdMap;
    const matched = nav[ch] ?? sharedMap[ch];
    if (matched) {
      sendKey(matched);
    }
  }, [handlePowerAction, mode, prefs.keyLayout, searchText, sendKey]);

  const handleSendTextToTv = useCallback(
    async (textPayload: string, pressEnter = false) => {
      if (!activeTv) return;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending text to TV…" });
      try {
        const res = await deliverSmartTextToTv(textPayload, {
          pressEnter,
          existingClient: clientRef.current,
          targetTv: activeTv,
        });
        setSearchText("");
        setMode("remote");
        toast.style = Toast.Style.Success;
        toast.title = "Sent text to TV";
        toast.message = res.method;
      } catch (err) {
        await showFailureToast(err, { title: "Failed to send text" });
      }
    },
    [activeTv]
  );

  const handlePasteClipboard = useCallback(async () => {
    const clip = await Clipboard.readText();
    if (!clip) {
      await showToast({ style: Toast.Style.Failure, title: "Mac clipboard is empty" });
      return;
    }
    await handleSendTextToTv(clip, false);
  }, [handleSendTextToTv]);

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
    liveState?.volumeMax && liveState.volumeLevel !== undefined
      ? Math.round((liveState.volumeLevel / liveState.volumeMax) * 100)
      : matchingSnap?.volumePercent;
  const appName =
    liveState?.currentAppLabel ?? resolvePackageDisplayName(liveState?.currentAppPackage) ?? matchingSnap?.appName;
  const isPlaying = matchingSnap?.playerState === "PLAYING";

  const keys =
    prefs.keyLayout === "hjkl"
      ? { up: "K", down: "J", left: "H", right: "L", home: "G" }
      : { up: "W", down: "S", left: "A", right: "D", home: "H" };

  const sharedDetailPane = (
    <List.Item.Detail
      markdown={renderTouchpadHudMarkdown({
        keyLayout: prefs.keyLayout,
        connected: Boolean(liveState?.connected),
        poweredOn,
        isPlaying,
        lastAction,
        lastActionLabel,
        volumePercent: liveVolPct,
        volumeMuted: liveMuted,
      })}
    />
  );

  const renderGlobalShortcuts = () => (
    <>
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
          title={mode === "remote" ? "Search Apps or Type on TV (/)" : "Back to Instant Remote Keys"}
          icon={mode === "remote" ? Icon.MagnifyingGlass : Icon.GameController}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => {
            setMode((m) => (m === "remote" ? "search" : "remote"));
            setSearchText("");
          }}
        />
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

  return (
    <List
      isShowingDetail
      filtering={false}
      isLoading={loadingInit || reconnecting}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={
        mode === "search"
          ? `Filter TV apps or type text for ${displayTvName ?? "TV"} (⌘T back to Remote Keys)…`
          : `${keys.up}${keys.left}${keys.down}${keys.right} Move • E/↵ OK • Q Back • ${keys.home} Home • O Settings • P Power • / Search`
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Input Mode & Room Switcher"
          value={`${mode}:${displayTvId}`}
          onChange={async (val) => {
            if (val === "mode:search") {
              setMode("search");
              setSearchText("");
            } else if (val.startsWith("remote:")) {
              setMode("remote");
              setSearchText("");
            } else if (val.startsWith("tv:")) {
              const targetId = val.slice(3);
              if (targetId !== activeTv?.id) {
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
          <List.Dropdown.Section title="Keyboard Mode">
            <List.Dropdown.Item
              title="Instant Remote Keys"
              value={`remote:${displayTvId}`}
              icon={Icon.GameController}
            />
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
        <List.Section title="Type or Search on TV">
          <List.Item
            id="type-to-tv-live"
            title={`Type "${searchText}" into TV Field`}
            icon={{ source: Icon.Keyboard, tintColor: Color.Purple }}
            accessories={[{ tag: { value: "↵ Send", color: Color.Purple } }]}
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

      <List.Section
        title="Controls"
        subtitle={displayTvName ? `${displayTvName}${appName ? ` • ${appName}` : ""}` : undefined}
      >
        {matchesFilter("Select OK Click Enter") && (
          <List.Item
            id="cmd-select"
            title="Select / OK"
            icon={{ source: Icon.CircleFilled, tintColor: Color.Blue }}
            accessories={[{ tag: "E  /  ↵" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Select (OK)" icon={Icon.CircleFilled} onAction={() => sendKey("select")} />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}

        {matchesFilter("Play Pause Media Resume") && (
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

        {matchesFilter("Mute Unmute Volume Audio") && (
          <List.Item
            id="cmd-mute"
            title={liveMuted ? "Unmute Audio" : "Mute Audio"}
            icon={{
              source: liveMuted ? Icon.SpeakerOff : Icon.SpeakerHigh,
              tintColor: liveMuted ? Color.Red : Color.SecondaryText,
            }}
            accessories={[...(liveVolPct !== undefined ? [{ text: `${liveVolPct}%` }] : []), { tag: "M  •  - / =" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action title="Toggle Mute" icon={Icon.SpeakerOff} onAction={() => sendKey("mute")} />
                <Action title="Increase Volume" icon={Icon.SpeakerUp} onAction={() => sendKey("volume_up")} />
                <Action title="Decrease Volume" icon={Icon.SpeakerDown} onAction={() => sendKey("volume_down")} />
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
