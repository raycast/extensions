import { Icon, Keyboard, LaunchType, MenuBarExtra, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { CURATED_TV_APPS } from "./core/app-catalog";
import {
  getActiveTvSync,
  getCachedStatusSnapshot,
  listPairedTvs,
  resolveActiveTv,
  setActiveTv,
} from "./core/device-registry";
import { dispatchQuickRemoteAction, fetchRichTvStatus, launchTvApp } from "./core/router";
import { safeLaunchCommand } from "./core/safe-launch";
import { CastV2Client } from "./protocols/cast-v2/cast-client";

const QUICK_MENU_APPS = CURATED_TV_APPS.filter((a) =>
  ["youtube", "netflix", "prime-video", "disney-plus", "spotify", "plex"].includes(a.id)
);

async function showMenuBarFailure(title: string, err: unknown): Promise<void> {
  const detail = err instanceof Error ? err.message : String(err);
  await showHUD(detail ? `${title}: ${detail}` : title);
}

export default function MenuBarCommand() {
  const syncTv = getActiveTvSync();
  const syncSnap = syncTv ? getCachedStatusSnapshot(syncTv.id) : undefined;

  const { data, isLoading, revalidate } = useCachedPromise(
    async () => {
      const [tv, tvs] = await Promise.all([resolveActiveTv(), listPairedTvs()]);
      if (!tv) {
        return { activeTv: undefined, allTvs: tvs, snapshot: undefined };
      }
      try {
        const { tv: freshTv, snapshot } = await fetchRichTvStatus(tv);
        return { activeTv: freshTv, allTvs: tvs, snapshot };
      } catch {
        return { activeTv: tv, allTvs: tvs, snapshot: getCachedStatusSnapshot(tv.id) };
      }
    },
    [],
    { keepPreviousData: true }
  );

  const activeTv = data?.activeTv;
  const allTvs = data?.allTvs ?? [];
  const snapshot = data?.snapshot ?? syncSnap;
  const displayTvName = activeTv?.name ?? syncTv?.name;

  if (!activeTv && !syncTv) {
    return (
      <MenuBarExtra icon={Icon.Monitor} tooltip="Android TV Remote" isLoading={isLoading}>
        <MenuBarExtra.Item title="No Android TV Paired" icon={Icon.ExclamationMark} />
        <MenuBarExtra.Item
          title="Pair Android TV…"
          icon={Icon.Key}
          onAction={() =>
            safeLaunchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated }, "Could not open TV pairing", {
              useHud: true,
            })
          }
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
      revalidate();
    } catch (err) {
      await showMenuBarFailure("Failed to set TV volume", err);
    } finally {
      cast.disconnect();
    }
  }

  return (
    <MenuBarExtra
      icon={snapshot?.playerState === "PLAYING" ? Icon.PlayFilled : Icon.Monitor}
      title={shortTitle}
      tooltip={`${displayTvName ?? "Android TV"}${snapshot?.mediaTitle ? ` — ${snapshot.mediaTitle}` : ""}`}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={displayTvName ?? "Android TV"}>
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
          onAction={() =>
            safeLaunchCommand({ name: "remote", type: LaunchType.UserInitiated }, "Could not open Android TV Remote", {
              useHud: true,
            })
          }
        />
      </MenuBarExtra.Section>

      {activeTv && (
        <>
          <MenuBarExtra.Section title="Playback & Audio">
            <MenuBarExtra.Item
              title={snapshot?.playerState === "PLAYING" ? "Pause" : "Play / Pause"}
              icon={snapshot?.playerState === "PLAYING" ? Icon.Pause : Icon.Play}
              onAction={async () => {
                try {
                  await dispatchQuickRemoteAction("play_pause", activeTv);
                  revalidate();
                } catch (err) {
                  await showMenuBarFailure("Playback command failed", err);
                }
              }}
            />
            <MenuBarExtra.Item
              title={snapshot?.volumeMuted ? "Unmute" : "Mute"}
              icon={Icon.SpeakerOff}
              onAction={async () => {
                try {
                  await dispatchQuickRemoteAction("mute", activeTv);
                  revalidate();
                } catch (err) {
                  await showMenuBarFailure("Mute command failed", err);
                }
              }}
            />
            <MenuBarExtra.Submenu
              title={snapshot?.volumePercent !== undefined ? `Volume (${snapshot.volumePercent}%)` : "Volume Presets"}
              icon={Icon.SpeakerHigh}
            >
              <MenuBarExtra.Section>
                <MenuBarExtra.Item
                  title="Step Up (+)"
                  icon={Icon.SpeakerUp}
                  onAction={async () => {
                    try {
                      await dispatchQuickRemoteAction("volume_up", activeTv);
                    } catch (err) {
                      await showMenuBarFailure("Volume Up failed", err);
                    }
                  }}
                />
                <MenuBarExtra.Item
                  title="Step Down (-)"
                  icon={Icon.SpeakerDown}
                  onAction={async () => {
                    try {
                      await dispatchQuickRemoteAction("volume_down", activeTv);
                    } catch (err) {
                      await showMenuBarFailure("Volume Down failed", err);
                    }
                  }}
                />
              </MenuBarExtra.Section>
              <MenuBarExtra.Section>
                <MenuBarExtra.Item title="12% (Night Mode)" onAction={() => setExactVolume(12)} />
                <MenuBarExtra.Item title="25% (Low)" onAction={() => setExactVolume(25)} />
                <MenuBarExtra.Item title="50% (Medium)" onAction={() => setExactVolume(50)} />
                <MenuBarExtra.Item title="75% (Cinema)" onAction={() => setExactVolume(75)} />
              </MenuBarExtra.Section>
            </MenuBarExtra.Submenu>
          </MenuBarExtra.Section>

          <MenuBarExtra.Section title="Quick Launch">
            {QUICK_MENU_APPS.map((app) => (
              <MenuBarExtra.Item
                key={app.id}
                title={app.name}
                icon={Icon.Play}
                onAction={async () => {
                  try {
                    await launchTvApp(app, activeTv);
                    await showHUD(`Launched ${app.name} on ${activeTv.name}`);
                  } catch (err) {
                    await showMenuBarFailure(`Failed to launch ${app.name}`, err);
                  }
                }}
              />
            ))}
          </MenuBarExtra.Section>

          <MenuBarExtra.Section title="Power & Rooms">
            <MenuBarExtra.Item
              title="TV Settings"
              icon={Icon.Gear}
              onAction={async () => {
                try {
                  await dispatchQuickRemoteAction("settings", activeTv);
                } catch (err) {
                  await showMenuBarFailure("Failed to open TV Settings", err);
                }
              }}
            />
            <MenuBarExtra.Item
              title="Wake TV"
              icon={Icon.Bolt}
              onAction={async () => {
                try {
                  await dispatchQuickRemoteAction("wakeup", activeTv);
                  await showHUD(`Woke ${activeTv.name}`);
                  revalidate();
                } catch (err) {
                  await showMenuBarFailure("Wake failed", err);
                }
              }}
            />
            <MenuBarExtra.Item
              title="Sleep TV"
              icon={Icon.Moon}
              onAction={async () => {
                try {
                  await dispatchQuickRemoteAction("sleep", activeTv);
                  await showHUD(`${activeTv.name} sleeping`);
                  revalidate();
                } catch (err) {
                  await showMenuBarFailure("Sleep failed", err);
                }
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
                      revalidate();
                    }}
                  />
                ))}
              </MenuBarExtra.Submenu>
            )}
          </MenuBarExtra.Section>
        </>
      )}
    </MenuBarExtra>
  );
}
