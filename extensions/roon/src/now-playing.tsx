import { Action, ActionPanel, Detail, environment, Icon, Keyboard } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { playerPicture } from "./picture";
import type { Roon } from "./roon";
import { open, showFailure } from "./run";
import { COVER_SIZE, type Started } from "./screens";
import { useCovers } from "./use-covers";
import { useQueue } from "./use-queue";
import { connect, useRoon } from "./use-roon";
import {
  cut,
  escapeMarkdown,
  formatTime,
  isPlaying as isZonePlaying,
  nextRepeat,
  progressBar,
  REPEAT_LABELS,
  splitTitle,
  upNext,
  volumeLabel,
  type Zone,
} from "./view";
import { isMuted as isZoneMuted, mutable, stepVolume, toggleMute } from "./volume";

// The window has room for this many rows. The action bar hides the next one.
const MAX_ROWS = 7;
const MAX_NEXT = 3;
// About what fits. Raycast would cut from the middle, where a concerto or symphony has its number.
const NEXT_WIDTH = 32;

// Raycast AI has just started this music, or the user has chosen it from what the AI offers.
type Props = { launchContext?: { started?: Started } };

type Seen = { line1: string; line2?: string; line3?: string; image?: string };

// The panel on the right cuts long text off, so everything about the track is on this card, where it wraps.
function useCard(started: Started | undefined, roon: Roon | undefined, playing: Zone["now_playing"]) {
  const seen = useRef<Seen>(undefined);
  // The zones saved before the first connection still have the track before the one that has just been started. Once Roon
  // is gone there are no addresses for covers, so what was there stays.
  if (playing && (roon || (!started && !seen.current))) {
    const { image_key: key, three_line } = playing;
    seen.current = { ...three_line, image: key && roon ? roon.imageUrl(key, COVER_SIZE) : undefined };
  }
  const isTrack = !!seen.current;
  const { line1, line2, line3, image } = seen.current ?? {
    line1: started?.title ?? "",
    line2: started?.about,
    line3: undefined,
    image: started?.cover,
  };
  const [loaded] = useCovers([image]);
  // Nothing yet, and not a track without a cover.
  const cover = !roon && !image ? undefined : loaded;
  const card = useMemo(() => {
    // The name of an album can have a colon too, as in "Mahler: Symphony No. 2".
    const [title, movement] = isTrack ? splitTitle(line1) : [line1];
    const isDark = environment.appearance === "dark";
    const names = { title, movement, artists: line2?.replaceAll(" / ", " · "), album: line3 };
    // For VoiceOver, which cannot read the text in the picture. An empty line in it would end the image.
    const spoken = escapeMarkdown(Object.values(names).filter(Boolean).join(", ").replace(/\s+/g, " "));
    return `![${spoken}](${playerPicture(names, { isDark, cover })})`;
  }, [isTrack, line1, line2, line3, cover]);
  return { card, isTrack };
}

export default function NowPlaying({ launchContext }: Props) {
  const started = launchContext?.started;
  const { roon, zone, control, isConnected, isLoading, empty } = useRoon({ only: started?.zone });
  const { queue } = useQueue({ roon, zone, isConnected });
  const playing = zone?.now_playing;
  const isPlaying = isZonePlaying(zone);
  const { card, isTrack } = useCard(started, roon, playing);

  // The position changes without a zone update, also when a paused track is moved, so it is read again every second.
  const [, setPosition] = useState<number | null>();
  useEffect(() => {
    if (!isConnected) return;
    const timer = setInterval(() => setPosition(zone?.now_playing?.seek_position), 1000);
    return () => clearInterval(timer);
  }, [zone, isConnected]);

  // What was saved before the music started would show the track before it, and a zone that was empty has none at first.
  const isOffline = !roon && !isLoading;
  if (started && (isLoading || (isPlaying && !playing) || (isOffline && !isTrack))) {
    return (
      <Detail
        isLoading={!isOffline}
        markdown={card}
        metadata={
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Zone"
              text={zone?.display_name ?? started.zone.name}
              icon={isOffline ? Icon.WifiDisabled : Icon.SpeakerOn}
            />
          </Detail.Metadata>
        }
        actions={
          isOffline ? (
            <ActionPanel>
              <Action title="Connect to Roon" icon={Icon.Link} onAction={connect} />
            </ActionPanel>
          ) : undefined
        }
      />
    );
  }
  if (!zone || !playing) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={isLoading ? "" : [`# ${escapeMarkdown(empty.title)}`, empty.subtitle].filter(Boolean).join("\n\n")}
        actions={
          <ActionPanel>
            {isConnected ? (
              <>
                <Action title="Search Roon" icon={Icon.MagnifyingGlass} onAction={() => open("search")} />
                <Action title="Select Zone" icon={Icon.Speaker} onAction={() => open("select-zone")} />
              </>
            ) : (
              <Action title="Connect to Roon" icon={Icon.Link} onAction={connect} />
            )}
          </ActionPanel>
        }
      />
    );
  }

  const { line1, line2: artists, line3: album } = playing.three_line;
  const { length } = playing;
  const position = playing.seek_position == null ? undefined : Math.max(0, playing.seek_position);
  const hasProgress = position !== undefined && !!length;
  const isLiveRadio = !length && zone.is_seek_allowed === false;
  const progress = [position, length].filter((value) => value !== undefined && value !== null) as number[];
  const loop = zone.settings?.loop ?? "disabled";
  const shuffle = !!zone.settings?.shuffle;
  const outputs = zone.outputs ?? [];
  const hasVolume = outputs.some((output) => output.volume);
  const isMuted = isZoneMuted(zone);
  const playback = [shuffle && "Shuffle", loop !== "disabled" && `Repeat ${REPEAT_LABELS[loop]}`].filter(Boolean);
  const rows = 2 + [hasProgress, hasVolume, playback.length].filter(Boolean).length;
  // With Repeat Track, the same track comes next and not the queue.
  const next = loop === "loop_one" ? [] : upNext(queue ?? [], zone, Math.min(MAX_ROWS - rows, MAX_NEXT));
  const run = (task: () => Promise<unknown>) => () => task().catch(showFailure);

  return (
    <Detail
      isLoading={isLoading}
      markdown={card}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title={isPlaying ? "Playing" : "Paused"}
            text={isLiveRadio ? "Live Radio" : progress.map(formatTime).join(" / ")}
            icon={!isConnected ? Icon.WifiDisabled : isPlaying ? Icon.Play : Icon.Pause}
          />
          {hasProgress ? (
            <Detail.Metadata.Label
              title={`${formatTime(length - position)} left`}
              text={progressBar(position, length)}
            />
          ) : null}
          <Detail.Metadata.Label
            title={hasVolume ? "Zone" : "Zone · Fixed Volume"}
            text={zone.display_name}
            icon={isMuted ? Icon.SpeakerOff : Icon.SpeakerOn}
          />
          {hasVolume ? <Detail.Metadata.Label title="Volume" text={outputs.map(volumeLabel).join(", ")} /> : null}
          {playback.length ? <Detail.Metadata.Label title="Playback" text={playback.join(", ")} /> : null}
          {next.length ? <Detail.Metadata.Separator /> : null}
          {next.map(({ id, label, title, length }) => (
            <Detail.Metadata.Label
              key={id}
              title={[label, length && formatTime(length)].filter(Boolean).join(" · ")}
              text={cut(title, NEXT_WIDTH)}
            />
          ))}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {roon ? (
            <>
              <ActionPanel.Section>
                <Action
                  title={isPlaying ? "Pause" : "Play"}
                  icon={isPlaying ? Icon.Pause : Icon.Play}
                  onAction={run(() => control("playpause"))}
                />
                {zone.is_next_allowed === false ? null : (
                  <Action
                    title="Next Track"
                    icon={Icon.Forward}
                    shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
                    onAction={run(() => control("next"))}
                  />
                )}
                {zone.is_previous_allowed === false ? null : (
                  <Action
                    title="Previous Track"
                    icon={Icon.Rewind}
                    shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
                    onAction={run(() => control("previous"))}
                  />
                )}
                {zone.is_seek_allowed ? (
                  <>
                    <Action
                      title="Fast Forward 15 Seconds"
                      icon={Icon.ArrowClockwise}
                      shortcut={{ modifiers: ["opt", "shift"], key: "arrowRight" }}
                      onAction={run(() => roon.seekBy(zone, 15))}
                    />
                    <Action
                      title="Rewind 15 Seconds"
                      icon={Icon.ArrowCounterClockwise}
                      shortcut={{ modifiers: ["opt", "shift"], key: "arrowLeft" }}
                      onAction={run(() => roon.seekBy(zone, -15))}
                    />
                  </>
                ) : null}
              </ActionPanel.Section>
              <ActionPanel.Section>
                {hasVolume ? (
                  <>
                    <Action
                      title="Increase Volume"
                      icon={Icon.SpeakerUp}
                      shortcut={{ modifiers: ["opt"], key: "arrowUp" }}
                      onAction={run(() => stepVolume(roon, zone, 1))}
                    />
                    <Action
                      title="Decrease Volume"
                      icon={Icon.SpeakerDown}
                      shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
                      onAction={run(() => stepVolume(roon, zone, -1))}
                    />
                    {mutable(zone).length ? (
                      <Action
                        title={isMuted ? "Unmute" : "Mute"}
                        icon={isMuted ? Icon.SpeakerOn : Icon.SpeakerOff}
                        // Option with a letter alone is often taken by macOS or other apps.
                        shortcut={{ modifiers: ["opt", "shift"], key: "m" }}
                        onAction={run(() => toggleMute(roon, zone))}
                      />
                    ) : null}
                  </>
                ) : null}
                <Action
                  title={shuffle ? "Turn off Shuffle" : "Turn on Shuffle"}
                  icon={Icon.Shuffle}
                  shortcut={{ modifiers: ["opt", "shift"], key: "s" }}
                  onAction={run(() => roon.changeSettings(zone, { shuffle: !shuffle }))}
                />
                <Action
                  title={`Set Repeat to ${REPEAT_LABELS[nextRepeat(loop)]}`}
                  icon={Icon.Repeat}
                  shortcut={{ modifiers: ["opt", "shift"], key: "r" }}
                  onAction={run(() => roon.changeSettings(zone, { loop: nextRepeat(loop) }))}
                />
              </ActionPanel.Section>
            </>
          ) : (
            <Action title="Connect to Roon" icon={Icon.Link} onAction={connect} />
          )}
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Track Information"
              icon={Icon.CopyClipboard}
              content={[line1, artists, album].filter(Boolean).join("\n")}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action
              title="Show Queue"
              icon={Icon.BulletPoints}
              shortcut={{ modifiers: ["opt", "shift"], key: "q" }}
              onAction={() => open("queue", started && { zone: started.zone })}
            />
            <Action
              title="Select Zone"
              icon={Icon.Speaker}
              shortcut={{ modifiers: ["opt", "shift"], key: "z" }}
              onAction={() => open("select-zone")}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
