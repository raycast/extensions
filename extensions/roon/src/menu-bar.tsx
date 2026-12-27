import { environment, getPreferenceValues, Icon, LaunchType, MenuBarExtra } from "@raycast/api";
import { setTimeout as delay } from "node:timers/promises";
import { useEffect, useState } from "react";
import { cover } from "./icons";
import { open, showFailure } from "./run";
import { saveZone } from "./store";
import { connect, useRoon } from "./use-roon";
import {
  canPlay,
  cut,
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

// A refresh in the background only has to keep the title current. Opening the menu starts a full run.
const isBackground = environment.launchType === LaunchType.Background;

export default function MenuBar() {
  // Unset right after an update, until Raycast has stored the default.
  const { showTitle } = getPreferenceValues<Partial<Preferences.MenuBar>>();
  const { roon, zone, preferred, setPreferred, isConnected, isLoading, empty } = useRoon({ polite: isBackground });
  const playing = zone?.now_playing;
  const track = playing?.three_line;
  const isPlaying = isZonePlaying(zone);
  const outputs = zone?.outputs ?? [];
  const loop = zone?.settings?.loop ?? "disabled";
  const shuffle = !!zone?.settings?.shuffle;

  const zoneId = zone?.zone_id;
  const [queue, setQueue] = useState<QueueItem[]>();
  const hasQueue = !isBackground && !!roon && !!zoneId;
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
  // Raycast mixes up the actions of items that look the same, so a repeated title gets its position.
  const nextTitles = next
    .map((item) => menuTitle(item.three_line.line1, 60))
    .map((title, index, titles) => (titles.indexOf(title) < index ? `${index + 1}. ${title}` : title));

  const [isSending, setIsSending] = useState(false);
  // Raycast stops this command once nothing is loading, so it stays until Roon has reported the change.
  const run = (task: () => Promise<unknown>) => async () => {
    setIsSending(true);
    try {
      await task();
      await delay(SETTLE);
    } catch (error) {
      await showFailure(error);
    } finally {
      setIsSending(false);
    }
  };
  const choose = (name: string | undefined) =>
    run(async () => {
      await saveZone(name);
      setPreferred(name);
    });

  const [work, movement] = track ? splitTitle(track.line1) : [];
  const details = [
    { line: movement, icon: Icon.Music },
    { line: track?.line2, icon: Icon.Microphone },
    { line: track?.line3, icon: Icon.Cd },
  ];
  const image = roon && playing?.image_key ? cover(roon.imageUrl(playing.image_key)) : Icon.Music;

  return (
    <MenuBarExtra
      isLoading={isLoading || isSending || (hasQueue && !queue)}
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
      {roon && zone ? (
        <>
          <MenuBarExtra.Section>
            {canPlay(zone) ? (
              <MenuBarExtra.Item
                title={isPlaying ? "Pause" : "Play"}
                icon={isPlaying ? Icon.Pause : Icon.Play}
                onAction={run(() => roon.control(zone, "playpause"))}
              />
            ) : null}
            {zone.is_next_allowed === false ? null : (
              <MenuBarExtra.Item
                title="Next Track"
                icon={Icon.Forward}
                shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
                onAction={run(() => roon.control(zone, "next"))}
              />
            )}
            {zone.is_previous_allowed === false ? null : (
              <MenuBarExtra.Item
                title="Previous Track"
                icon={Icon.Rewind}
                shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
                onAction={run(() => roon.control(zone, "previous"))}
              />
            )}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            {next.length ? (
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
                  onAction={run(() => stepVolume(roon, zone, 1))}
                />
                <MenuBarExtra.Item
                  title="Decrease Volume"
                  icon={Icon.SpeakerDown}
                  shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
                  onAction={run(() => stepVolume(roon, zone, -1))}
                />
                {mutable(zone).length ? (
                  <MenuBarExtra.Item
                    title={isMuted(zone) ? "Unmute" : "Mute"}
                    icon={isMuted(zone) ? Icon.SpeakerOn : Icon.SpeakerOff}
                    onAction={run(() => toggleMute(roon, zone))}
                  />
                ) : null}
              </MenuBarExtra.Submenu>
            ) : null}
            <MenuBarExtra.Item
              title="Shuffle"
              subtitle={shuffle ? "On" : "Off"}
              icon={Icon.Shuffle}
              onAction={run(() => roon.changeSettings(zone, { shuffle: !shuffle }))}
            />
            <MenuBarExtra.Item
              title="Repeat"
              subtitle={REPEAT_LABELS[loop]}
              icon={Icon.Repeat}
              onAction={run(() => roon.changeSettings(zone, { loop: nextRepeat(loop) }))}
            />
          </MenuBarExtra.Section>
        </>
      ) : null}
      <MenuBarExtra.Section>
        {roon ? (
          <>
            <MenuBarExtra.Submenu title={`Zone: ${preferred ?? "Automatic"}`} icon={Icon.Speaker}>
              <MenuBarExtra.Item
                title="Automatic"
                icon={preferred ? Icon.Circle : Icon.CheckCircle}
                onAction={choose(undefined)}
              />
              {roon.zones.map(({ zone_id, display_name, state }) => (
                <MenuBarExtra.Item
                  key={zone_id}
                  title={display_name}
                  subtitle={state === "playing" ? "Playing" : undefined}
                  icon={preferred === display_name ? Icon.CheckCircle : Icon.Circle}
                  onAction={choose(display_name)}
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
