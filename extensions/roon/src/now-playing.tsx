import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { open, showFailure } from "./run";
import { connect, useRoon } from "./use-roon";
import {
  escapeMarkdown,
  formatTime,
  isPlaying as isZonePlaying,
  nextRepeat,
  REPEAT_LABELS,
  splitTitle,
  volumeLabel,
} from "./view";
import { isMuted as isZoneMuted, mutable, stepVolume, toggleMute } from "./volume";

export default function NowPlaying() {
  const { roon, zone, isConnected, isLoading, empty } = useRoon();
  const playing = zone?.now_playing;
  const isPlaying = isZonePlaying(zone);

  // The position moves on without a zone update, so it is read again every second.
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!isPlaying || !isConnected) return;
    const timer = setInterval(() => refresh((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, [isPlaying, isConnected]);

  if (!zone || !playing) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={isLoading ? "" : [`# ${escapeMarkdown(empty.title)}`, empty.subtitle].filter(Boolean).join("\n\n")}
        actions={
          <ActionPanel>
            {isConnected ? (
              <Action title="Search Roon" icon={Icon.MagnifyingGlass} onAction={() => open("search")} />
            ) : (
              <Action title="Connect to Roon" icon={Icon.Link} onAction={connect} />
            )}
          </ActionPanel>
        }
      />
    );
  }

  const { line1, line2: artists, line3: album } = playing.three_line;
  const [work, movement] = splitTitle(line1);
  const cover =
    roon && playing.image_key ? `![](${roon.imageUrl(playing.image_key, 600)}&raycast-height=140)` : undefined;
  // The panel on the right cuts long text off, so everything about the track is on the left, where it wraps.
  const markdown = [
    cover,
    `## ${escapeMarkdown(work)}`,
    movement && `**${escapeMarkdown(movement)}**`,
    artists && escapeMarkdown(artists),
    album && `*${escapeMarkdown(album)}*`,
  ];
  const position = playing.seek_position ?? undefined;
  const progress = [position, playing.length].filter((value) => value !== undefined && value !== null) as number[];
  const loop = zone.settings?.loop ?? "disabled";
  const shuffle = !!zone.settings?.shuffle;
  const outputs = zone.outputs ?? [];
  const isMuted = isZoneMuted(zone);
  const run = (task: () => Promise<unknown>) => () => task().catch(showFailure);

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown.filter(Boolean).join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title={isPlaying ? "Playing" : "Paused"}
            text={progress.map(formatTime).join(" / ")}
            icon={!isConnected ? Icon.WifiDisabled : isPlaying ? Icon.Play : Icon.Pause}
          />
          <Detail.Metadata.Label title="Zone" text={zone.display_name} />
          <Detail.Metadata.Label title="Volume" text={outputs.map(volumeLabel).join(", ")} />
          <Detail.Metadata.Label title="Shuffle" text={shuffle ? "On" : "Off"} />
          <Detail.Metadata.Label title="Repeat" text={REPEAT_LABELS[loop]} />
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
                  onAction={run(() => roon.control(zone, "playpause"))}
                />
                {zone.is_next_allowed === false ? null : (
                  <Action
                    title="Next Track"
                    icon={Icon.Forward}
                    shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
                    onAction={run(() => roon.control(zone, "next"))}
                  />
                )}
                {zone.is_previous_allowed === false ? null : (
                  <Action
                    title="Previous Track"
                    icon={Icon.Rewind}
                    shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
                    onAction={run(() => roon.control(zone, "previous"))}
                  />
                )}
                {zone.is_seek_allowed ? (
                  <>
                    <Action
                      title="Forward 15 Seconds"
                      icon={Icon.ArrowClockwise}
                      shortcut={{ modifiers: ["opt", "shift"], key: "arrowRight" }}
                      onAction={run(() => roon.seekBy(zone, 15))}
                    />
                    <Action
                      title="Back 15 Seconds"
                      icon={Icon.ArrowCounterClockwise}
                      shortcut={{ modifiers: ["opt", "shift"], key: "arrowLeft" }}
                      onAction={run(() => roon.seekBy(zone, -15))}
                    />
                  </>
                ) : null}
              </ActionPanel.Section>
              <ActionPanel.Section>
                {outputs.some((output) => output.volume) ? (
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
              onAction={() => open("queue")}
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
