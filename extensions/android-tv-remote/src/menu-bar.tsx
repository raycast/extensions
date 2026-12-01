import { Icon, LaunchType, MenuBarExtra, launchCommand, showHUD, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { CURATED_TV_APPS } from "./core/app-catalog";
import {
  CachedTvStatusSnapshot,
  UnifiedDeviceRecord,
  getActiveTvSync,
  getCachedStatusSnapshot,
  listPairedTvs,
  resolveActiveTv,
  setActiveTv,
} from "./core/device-registry";
import { dispatchQuickRemoteAction, fetchRichTvStatus, launchTvApp } from "./core/router";
import { CastV2Client } from "./protocols/cast-v2/cast-client";

const QUICK_MENU_APPS = CURATED_TV_APPS.filter((a) =>
  ["youtube", "netflix", "prime-video", "disney-plus", "spotify", "plex"].includes(a.id)
);

export default function MenuBarCommand() {
  const syncTv = getActiveTvSync();
  const syncSnap = syncTv ? getCachedStatusSnapshot(syncTv.id) : undefined;

  const [activeTv, setActiveTvState] = useState<UnifiedDeviceRecord | undefined>(syncTv);
  const [allTvs, setAllTvs] = useState<UnifiedDeviceRecord[]>(syncTv ? [syncTv] : []);
  const [snapshot, setSnapshot] = useState<CachedTvStatusSnapshot | undefined>(syncSnap);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [tv, tvs] = await Promise.all([resolveActiveTv(), listPairedTvs()]);
        if (!mounted) return;
        setAllTvs(tvs);
        setActiveTvState(tv);
        if (tv) {
          const { snapshot: fresh } = await fetchRichTvStatus(tv);
          if (mounted) setSnapshot(fresh);
        }
      } catch {
        // Keep last cached snapshot on transient network hiccup
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  if (!activeTv) {
    return (
      <MenuBarExtra icon={Icon.Monitor} tooltip="Android TV Remote" isLoading={isLoading}>
        <MenuBarExtra.Item title="No Android TV Paired" icon={Icon.ExclamationMark} />
        <MenuBarExtra.Item
          title="Pair Android TV…"
          icon={Icon.Key}
          onAction={() => launchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated })}
        />
      </MenuBarExtra>
    );
  }

  const shortTitle = snapshot?.mediaTitle
    ? snapshot.mediaTitle.length > 22
      ? `${snapshot.mediaTitle.slice(0, 21)}…`
      : snapshot.mediaTitle
    : snapshot?.appName && snapshot.poweredOn
      ? snapshot.appName
      : undefined;

  async function setExactVolume(percent: number) {
    if (!activeTv) return;
    const cast = new CastV2Client(activeTv.endpoints.ip, activeTv.endpoints.castPort);
    try {
      await cast.setVolume(percent / 100);
      await showHUD(`${activeTv.name}: Volume ${percent}%`);
    } finally {
      cast.disconnect();
    }
  }

  return (
    <MenuBarExtra
      icon={snapshot?.playerState === "PLAYING" ? Icon.PlayFilled : Icon.Monitor}
      title={shortTitle}
      tooltip={`${activeTv.name}${snapshot?.mediaTitle ? ` — ${snapshot.mediaTitle}` : ""}`}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={activeTv.name}>
        <MenuBarExtra.Item
          title={
            !snapshot?.online
              ? "Offline / Deep Sleep"
              : !snapshot.poweredOn
                ? "Standby"
                : snapshot.mediaTitle
                  ? `${snapshot.mediaTitle}${snapshot.mediaSubtitle ? ` • ${snapshot.mediaSubtitle}` : ""}`
                  : snapshot.appName || "Awake & Ready"
          }
          icon={snapshot?.online && snapshot.poweredOn ? Icon.CheckCircle : Icon.Moon}
        />
        <MenuBarExtra.Item
          title="Open Interactive Remote…"
          icon={Icon.GameController}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => launchCommand({ name: "remote", type: LaunchType.UserInitiated })}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Playback & Audio">
        <MenuBarExtra.Item
          title={snapshot?.playerState === "PLAYING" ? "Pause" : "Play / Pause"}
          icon={snapshot?.playerState === "PLAYING" ? Icon.Pause : Icon.Play}
          onAction={async () => {
            await dispatchQuickRemoteAction("play_pause", activeTv);
          }}
        />
        <MenuBarExtra.Item
          title={snapshot?.volumeMuted ? "Unmute" : "Mute"}
          icon={Icon.SpeakerOff}
          onAction={async () => {
            await dispatchQuickRemoteAction("mute", activeTv);
          }}
        />
        <MenuBarExtra.Submenu
          title={snapshot?.volumePercent !== undefined ? `Volume (${snapshot.volumePercent}%)` : "Volume Presets"}
          icon={Icon.SpeakerHigh}
        >
          <MenuBarExtra.Item
            title="Step Up (+)"
            icon={Icon.SpeakerUp}
            onAction={() => dispatchQuickRemoteAction("volume_up", activeTv)}
          />
          <MenuBarExtra.Item
            title="Step Down (-)"
            icon={Icon.SpeakerDown}
            onAction={() => dispatchQuickRemoteAction("volume_down", activeTv)}
          />
          <MenuBarExtra.Separator />
          <MenuBarExtra.Item title="12% (Night Mode)" onAction={() => setExactVolume(12)} />
          <MenuBarExtra.Item title="25% (Low)" onAction={() => setExactVolume(25)} />
          <MenuBarExtra.Item title="50% (Medium)" onAction={() => setExactVolume(50)} />
          <MenuBarExtra.Item title="75% (Cinema)" onAction={() => setExactVolume(75)} />
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Quick Launch">
        {QUICK_MENU_APPS.map((app) => (
          <MenuBarExtra.Item
            key={app.id}
            title={app.name}
            icon={Icon.Play}
            onAction={async () => {
              await launchTvApp(app, activeTv);
              await showHUD(`Launched ${app.name} on ${activeTv.name}`);
            }}
          />
        ))}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Power & Rooms">
        <MenuBarExtra.Item
          title="Wake TV"
          icon={Icon.Bolt}
          onAction={async () => {
            await dispatchQuickRemoteAction("wakeup", activeTv);
            await showHUD(`Woke ${activeTv.name}`);
          }}
        />
        <MenuBarExtra.Item
          title="Sleep TV"
          icon={Icon.Moon}
          onAction={async () => {
            await dispatchQuickRemoteAction("sleep", activeTv);
            await showHUD(`${activeTv.name} sleeping`);
          }}
        />
        {allTvs.length > 1 && (
          <MenuBarExtra.Submenu title="Switch Active TV" icon={Icon.Switch}>
            {allTvs.map((tv) => (
              <MenuBarExtra.Item
                key={tv.id}
                title={tv.name}
                icon={tv.id === activeTv.id ? Icon.CheckCircle : Icon.Monitor}
                onAction={async () => {
                  await setActiveTv(tv.id);
                  await showHUD(`Active TV: ${tv.name}`);
                }}
              />
            ))}
          </MenuBarExtra.Submenu>
        )}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
