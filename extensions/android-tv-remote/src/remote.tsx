import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Image,
  LaunchType,
  List,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  launchCommand,
  open,
  openCommandPreferences,
  showHUD,
  showToast,
  Keyboard,
} from "@raycast/api";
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
  ExtensionPreferences,
  connectResilientRemote,
  deliverSmartTextToTv,
  dispatchQuickRemoteAction,
  fetchRichTvStatus,
  launchScannedTvApp,
  launchTvApp,
  openUrlOrMediaOnTv,
} from "./core/router";
import { getActiveBrowserMediaTab } from "./macos/browser-bridge";
import { ScannedTvApp } from "./protocols/adb/adb-scanner";
import { RemoteActionName } from "./protocols/remote-v2/keycodes";
import { AtvRemoteClient, LiveTvRemoteState, PairingRevokedError } from "./protocols/remote-v2/remote-client";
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
  play_pause: "⏯ Play / Pause",
  volume_up: "🔊 Vol +",
  volume_down: "🔉 Vol −",
  mute: "🔇 Mute",
  captions: "CC Subtitles",
  rewind: "⏪ Rewind",
  fast_forward: "⏩ Fast-Fwd",
  tv_input: "HDMI Input",
  wakeup: "⚡ Wake",
  sleep: "☾ Sleep",
};

export default function RemoteCommand() {
  const prefs = getPreferenceValues<ExtensionPreferences>();

  const initialTv = getActiveTvSync();
  const initialSnap = initialTv ? getCachedStatusSnapshot(initialTv.id) : undefined;

  const [activeTv, setActiveTvState] = useState<UnifiedDeviceRecord | undefined>(initialTv);
  const [allTvs, setAllTvs] = useState<UnifiedDeviceRecord[]>(initialTv ? [initialTv] : []);
  const [scannedApps, setScannedApps] = useState<ScannedTvApp[]>([]);
  const [loadingInit, setLoadingInit] = useState(!initialTv);
  const [reconnecting, setReconnecting] = useState(Boolean(initialTv));
  const [connectionError, setConnectionError] = useState<string | undefined>();
  const [liveState, setLiveState] = useState<LiveTvRemoteState | undefined>();
  const [castSnap, setCastSnap] = useState<CachedTvStatusSnapshot | undefined>(initialSnap);

  const [mode, setMode] = useState<"remote" | "search">("remote");
  const [searchText, setSearchText] = useState("");
  const [lastAction, setLastAction] = useState<RemoteActionName | null>(null);
  const [lastActionLabel, setLastActionLabel] = useState<string | null>(null);

  const clientRef = useRef<AtvRemoteClient | null>(null);
  const flashTimerRef = useRef<NodeJS.Timeout | null>(null);

  const connectToTv = useCallback(async (tv: UnifiedDeviceRecord) => {
    clientRef.current?.disconnect();
    clientRef.current = null;
    setReconnecting(true);
    setConnectionError(undefined);

    getScannedAppsForTv(tv.id)
      .then(setScannedApps)
      .catch(() => undefined);

    fetchRichTvStatus(tv)
      .then(({ snapshot }) => setCastSnap(snapshot))
      .catch(() => undefined);

    try {
      const { client, updatedTv } = await connectResilientRemote(tv, 1300);
      clientRef.current = client;
      setActiveTvState(updatedTv);
      setLiveState({ ...client.state });
      setReconnecting(false);

      client.on("state", (next: LiveTvRemoteState) => {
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
        setLiveState((prev) => (prev ? { ...prev, connected: false } : prev));
      });
    } catch (err) {
      setReconnecting(false);
      const msg = err instanceof Error ? err.message : String(err);
      setConnectionError(msg);
      if (err instanceof PairingRevokedError) {
        await showToast({
          style: Toast.Style.Failure,
          title: "TV Pairing Expired",
          message: "Re-pair this TV in Pair & Manage Android TVs",
        });
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [tv, list] = await Promise.all([resolveActiveTv(), listPairedTvs()]);
      if (!mounted) return;
      setAllTvs(list);
      setActiveTvState(tv);
      setLoadingInit(false);
      if (tv) {
        await connectToTv(tv);
      }
    })();

    return () => {
      mounted = false;
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      clientRef.current?.disconnect();
      clientRef.current = null;
    };
  }, [connectToTv]);

  const sendKey = useCallback(
    async (action: RemoteActionName) => {
      if (!activeTv) return;

      // 0ms Optimistic UI updates so fingertips feel hardware-instant!
      setLastAction(action);
      setLastActionLabel(ACTION_LABELS[action] ?? action);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setLastAction(null);
        setLastActionLabel(null);
      }, 240);

      if (action === "mute") {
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

      if (action === "wakeup") {
        const toast = await showToast({ style: Toast.Style.Animated, title: `Waking ${activeTv.name}…` });
        try {
          await dispatchQuickRemoteAction("wakeup", activeTv);
          toast.style = Toast.Style.Success;
          toast.title = `${activeTv.name} is awake`;
          await connectToTv(activeTv);
        } catch (err) {
          toast.style = Toast.Style.Failure;
          toast.title = "Wake failed";
          toast.message = err instanceof Error ? err.message : String(err);
        }
        return;
      }

      try {
        if (!clientRef.current || !clientRef.current.isConnected) {
          await connectToTv(activeTv);
        }
        await clientRef.current?.sendAction(action);
      } catch (err) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Remote command failed",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [activeTv, connectToTv]
  );

  useEffect(() => {
    if (mode !== "remote" || !searchText) return;

    const ch = searchText.slice(-1).toLowerCase();
    setSearchText("");

    if (ch === "/") {
      setMode("search");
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
    };
    const hjklMap: Record<string, RemoteActionName> = {
      k: "up",
      j: "down",
      h: "left",
      l: "right",
      e: "select",
      f: "select",
      q: "back",
    };
    const sharedMap: Record<string, RemoteActionName> = {
      " ": "play_pause",
      b: "back",
      g: "home",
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
      p: liveState?.poweredOn === false ? "wakeup" : "sleep",
    };

    const nav = prefs.keyLayout === "hjkl" ? hjklMap : wasdMap;
    const matched = nav[ch] ?? sharedMap[ch];
    if (matched) {
      sendKey(matched);
    }
  }, [liveState?.poweredOn, mode, prefs.keyLayout, searchText, sendKey]);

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
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to send text";
        toast.message = err instanceof Error ? err.message : String(err);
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
      await showHUD(res.summary);
      await closeMainWindow();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Browser handoff failed";
      toast.message = err instanceof Error ? err.message : String(err);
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
                onAction={() => launchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated })}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const poweredOn = liveState ? liveState.poweredOn : (castSnap?.poweredOn ?? true);
  const liveMuted = liveState?.volumeMuted ?? castSnap?.volumeMuted;
  const liveVolPct =
    liveState?.volumeMax && liveState.volumeLevel !== undefined
      ? Math.round((liveState.volumeLevel / liveState.volumeMax) * 100)
      : castSnap?.volumePercent;
  const appName =
    liveState?.currentAppLabel ?? resolvePackageDisplayName(liveState?.currentAppPackage) ?? castSnap?.appName;
  const isPlaying = castSnap?.playerState === "PLAYING";

  const keys =
    prefs.keyLayout === "hjkl"
      ? { up: "K", down: "J", left: "H", right: "L" }
      : { up: "W", down: "S", left: "A", right: "D" };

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
          title="Open YouTube TV Queue…"
          icon={Icon.Video}
          shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
          onAction={() => launchCommand({ name: "youtube-queue", type: LaunchType.UserInitiated })}
        />
        <Action
          title="Open Full TV App Launcher…"
          icon={Icon.AppWindowGrid3x3}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => launchCommand({ name: "apps", type: LaunchType.UserInitiated })}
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
          onAction={() => activeTv && connectToTv(activeTv)}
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
          ? `Filter TV apps or type text for ${activeTv?.name ?? "TV"} (⌘T back to Remote Keys)…`
          : `${keys.up}${keys.left}${keys.down}${keys.right} Move • E/↵ OK • Q Back • G Home • Space Play • / Search & Type`
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Input Mode & Room Switcher"
          value={`${mode}:${activeTv?.id ?? ""}`}
          onChange={async (val) => {
            if (val === "mode:search") {
              setMode("search");
              setSearchText("");
            } else if (val.startsWith("remote:")) {
              setMode("remote");
              setSearchText("");
            } else if (val.startsWith("tv:")) {
              const nextTv = await setActiveTv(val.slice(3));
              if (nextTv) await connectToTv(nextTv);
            }
          }}
        >
          <List.Dropdown.Section title="Keyboard Mode">
            <List.Dropdown.Item
              title="Instant Remote Keys"
              value={`remote:${activeTv?.id ?? ""}`}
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
                  icon={tv.id === activeTv?.id ? Icon.CheckCircle : Icon.Monitor}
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
                    await openUrlOrMediaOnTv(searchText, { targetTv: activeTv });
                    await closeMainWindow();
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
        subtitle={activeTv ? `${activeTv.name}${appName ? ` • ${appName}` : ""}` : undefined}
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
            accessories={[{ tag: "G" }]}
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

        {matchesFilter("Power Sleep Wake Standby Off On") && (
          <List.Item
            id="cmd-power"
            title={poweredOn ? "Put TV to Sleep" : "Wake TV"}
            icon={{ source: Icon.Power, tintColor: poweredOn ? Color.Orange : Color.Green }}
            accessories={[{ tag: "P" }]}
            detail={sharedDetailPane}
            actions={
              <ActionPanel>
                <Action
                  title={poweredOn ? "Sleep TV" : "Wake TV"}
                  icon={Icon.Power}
                  onAction={() => sendKey(poweredOn ? "sleep" : "wakeup")}
                />
                {renderGlobalShortcuts()}
              </ActionPanel>
            }
          />
        )}
      </List.Section>

      <List.Section title={scannedApps.length > 0 ? `Installed on ${activeTv?.name ?? "TV"}` : "Quick Apps"}>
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
                        await launchScannedTvApp(app, activeTv);
                        await closeMainWindow();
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
                      onAction={() => launchCommand({ name: "apps", type: LaunchType.UserInitiated })}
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
                          await launchTvApp(app, activeTv);
                          await closeMainWindow();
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
