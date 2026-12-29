import { environment, getPreferenceValues, Icon, type LaunchProps, LaunchType, MenuBarExtra } from "@raycast/api";
import { setTimeout as delay } from "node:timers/promises";
import { useEffect, useState } from "react";
import { cover } from "./icons";
import { open, showFailure } from "./run";
import { connect, useRoon } from "./use-roon";
import {
  canPlay,
  cut,
  distinct,
  findZone,
  isPlaying as isZonePlaying,
  menuTitle,
  nextRepeat,
  type QueueItem,
  REPEAT_LABELS,
  shortTitle,
  splitTitle,
  volumeLabel,
} from "./view";
import { isMuted, mutable, stepVolume, toggleMute } from "./volume";

const SETTLE = 2500;
const QUEUE_WAIT = 4000;
const UP_NEXT = 10;

// A refresh in the background waits for the connection while another command has it. The menu can be opened during
// that refresh and is then drawn by it, so it has to be complete.
const isBackground = environment.launchType === LaunchType.Background;

export default function MenuBar({ launchContext }: LaunchProps<{ launchContext?: { isAfterChange?: boolean } }>) {
  // Unset right after an update, until Raycast has stored the default.
  const { showTitle } = getPreferenceValues<Partial<Preferences.MenuBar>>();
  const { roon, zones, zone, chosen, choose, request, control, isConnected, isLoading, empty } = useRoon({
    polite: isBackground,
  });
  const playing = zone?.now_playing;
  const track = playing?.three_line;
  const isPlaying = isZonePlaying(zone);
  const outputs = zone?.outputs ?? [];
  const loop = zone?.settings?.loop ?? "disabled";
  const shuffle = !!zone?.settings?.shuffle;

  const zoneId = zone?.zone_id;
  const [queue, setQueue] = useState<QueueItem[]>();
  const hasQueue = !!roon && !!zoneId;
  useEffect(() => {
    if (!hasQueue) return;
    setQueue(undefined);
    // Raycast fails a run that never stops loading, so a queue that does not arrive counts as empty.
    const timer = setTimeout(() => setQueue((current) => current ?? []), QUEUE_WAIT);
    const stop = roon.watchQueue(zoneId, setQueue);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [hasQueue, zoneId]);
  const next = (hasQueue && queue?.slice(1, UP_NEXT + 1)) || [];
  const nextTitles = distinct(next.map((item) => menuTitle(item.three_line.line1, 60)));
  const zoneTitles = distinct((zones ?? []).map((item) => item.display_name));

  const [isSettling, setIsSettling] = useState(!!launchContext?.isAfterChange);
  useEffect(() => {
    if (!isSettling) return;
    const timer = setTimeout(() => setIsSettling(false), SETTLE);
    return () => clearTimeout(timer);
  }, []);
  // Counted, because another item can be chosen before the first one is done.
  const [sending, setSending] = useState(0);
  // Raycast stops this command once nothing is loading, so it stays until Roon has reported the change.
  const run = (task: () => Promise<unknown>) => async () => {
    setSending((count) => count + 1);
    try {
      await task();
      await delay(SETTLE);
    } catch (error) {
      await showFailure(error);
    } finally {
      setSending((count) => count - 1);
    }
  };
  const chosenZone = zones && findZone(zones, chosen);

  const [work, movement] = track ? splitTitle(track.line1) : [];
  const details = [
    { line: movement, icon: Icon.Music },
    { line: track?.line2, icon: Icon.Microphone },
    { line: track?.line3, icon: Icon.Cd },
  ];
  const image = roon && playing?.image_key ? cover(roon.imageUrl(playing.image_key)) : Icon.Music;

  return (
    <MenuBarExtra
      isLoading={isLoading || isSettling || sending > 0 || (hasQueue && !queue)}
      icon={!isConnected && !isLoading && !track ? Icon.WifiDisabled : track && !isPlaying ? Icon.Pause : Icon.Music}
      title={showTitle !== false && track ? menuTitle(track.line1) : undefined}
      tooltip={track ? [shortTitle(track.line1), track.line2].filter(Boolean).join("\n") : empty.title}
    >
      {track && work ? (
        <MenuBarExtra.Section title={zone?.display_name}>
          {/* Items without an action are greyed out, so the track opens Now Playing. */}
          <MenuBarExtra.Item title={cut(work, 60)} icon={image} onAction={() => open("now-playing")} />
          {details.map(({ line, icon }) =>
            line ? (
              <MenuBarExtra.Item
                key={icon}
                title={cut(line, 60)}
                tooltip={line}
                icon={icon}
                onAction={() => open("now-playing")}
              />
            ) : null,
          )}
        </MenuBarExtra.Section>
      ) : (
        <MenuBarExtra.Item title={isLoading ? "Connecting to Roon" : empty.title} />
      )}
      {isConnected && zone ? (
        <MenuBarExtra.Section>
          {canPlay(zone) ? (
            <MenuBarExtra.Item
              title={isPlaying ? "Pause" : "Play"}
              icon={isPlaying ? Icon.Pause : Icon.Play}
              onAction={run(() => control("playpause"))}
            />
          ) : null}
          {zone.is_next_allowed === false ? null : (
            <MenuBarExtra.Item
              title="Next Track"
              icon={Icon.Forward}
              shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
              onAction={run(() => control("next"))}
            />
          )}
          {zone.is_previous_allowed === false ? null : (
            <MenuBarExtra.Item
              title="Previous Track"
              icon={Icon.Rewind}
              shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
              onAction={run(() => control("previous"))}
            />
          )}
        </MenuBarExtra.Section>
      ) : null}
      {isConnected && zone ? (
        <MenuBarExtra.Section>
          {roon && next.length ? (
            <MenuBarExtra.Submenu title="Up Next" icon={Icon.BulletPoints}>
              {next.map((item, index) => (
                <MenuBarExtra.Item
                  key={item.queue_item_id}
                  title={nextTitles[index]}
                  subtitle={item.three_line.line2 && cut(item.three_line.line2, 30)}
                  icon={item.image_key ? cover(roon.imageUrl(item.image_key)) : Icon.Music}
                  onAction={run(() => roon.playFromHere(zone, item))}
                />
              ))}
              <MenuBarExtra.Section>
                <MenuBarExtra.Item title="Show Queue" onAction={() => open("queue")} />
              </MenuBarExtra.Section>
            </MenuBarExtra.Submenu>
          ) : !roon ? (
            <MenuBarExtra.Item title="Show Queue" icon={Icon.BulletPoints} onAction={() => open("queue")} />
          ) : null}
          {outputs.some((output) => output.volume) ? (
            <MenuBarExtra.Submenu
              title={`Volume: ${outputs.map(volumeLabel).join(", ")}`}
              icon={isMuted(zone) ? Icon.SpeakerOff : Icon.SpeakerHigh}
            >
              <MenuBarExtra.Item
                title="Increase Volume"
                icon={Icon.SpeakerUp}
                shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
                onAction={run(() => request((next) => stepVolume(next, zone, 1)))}
              />
              <MenuBarExtra.Item
                title="Decrease Volume"
                icon={Icon.SpeakerDown}
                shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
                onAction={run(() => request((next) => stepVolume(next, zone, -1)))}
              />
              {mutable(zone).length ? (
                <MenuBarExtra.Item
                  title={isMuted(zone) ? "Unmute" : "Mute"}
                  icon={isMuted(zone) ? Icon.SpeakerOn : Icon.SpeakerOff}
                  onAction={run(() => request((next) => toggleMute(next, zone)))}
                />
              ) : null}
            </MenuBarExtra.Submenu>
          ) : null}
          <MenuBarExtra.Item
            title="Shuffle"
            subtitle={shuffle ? "On" : "Off"}
            icon={Icon.Shuffle}
            onAction={run(() => request((next) => next.changeSettings(zone, { shuffle: !shuffle })))}
          />
          <MenuBarExtra.Item
            title="Repeat"
            subtitle={REPEAT_LABELS[loop]}
            icon={Icon.Repeat}
            onAction={run(() => request((next) => next.changeSettings(zone, { loop: nextRepeat(loop) })))}
          />
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section>
        {isConnected && zones ? (
          <>
            <MenuBarExtra.Submenu
              title={`Zone: ${chosenZone?.display_name ?? chosen?.name ?? "Automatic"}`}
              icon={Icon.Speaker}
            >
              <MenuBarExtra.Item
                title="Automatic"
                icon={chosen ? Icon.Circle : Icon.CheckCircle}
                onAction={run(() => choose(undefined))}
              />
              {zones.map((item, index) => (
                <MenuBarExtra.Item
                  key={item.zone_id}
                  title={zoneTitles[index]}
                  subtitle={item.state === "playing" ? "Playing" : undefined}
                  icon={item === chosenZone ? Icon.CheckCircle : Icon.Circle}
                  onAction={run(() => choose(item))}
                />
              ))}
              <MenuBarExtra.Section>
                <MenuBarExtra.Item title="Move Music to Another Zone" onAction={() => open("select-zone")} />
              </MenuBarExtra.Section>
            </MenuBarExtra.Submenu>
            <MenuBarExtra.Item title="Search Roon" icon={Icon.MagnifyingGlass} onAction={() => open("search")} />
          </>
        ) : isLoading || isConnected ? null : (
          <MenuBarExtra.Item title="Connect to Roon" icon={Icon.Link} onAction={connect} />
        )}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
