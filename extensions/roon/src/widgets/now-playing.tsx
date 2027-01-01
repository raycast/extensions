import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import type { Control } from "../roon";
import { open, showFailure } from "../run";
import { connect, useRoon } from "../use-roon";
import { isPlaying, splitTitle } from "../view";

// Only a subtitle can be gray, and it follows the title. These spaces are as wide as the icon above,
// so the gray lines start where the track title does.
const INDENT = "\u2003\u200a";

export default function NowPlaying() {
  const { zone, isLoading, control, empty, isConnected } = useRoon({ polite: true });
  const playing = zone?.now_playing;

  const [work, movement] = splitTitle(playing?.three_line.line1 ?? "");
  const artist = playing?.three_line.line2 ?? "";
  const album = playing?.three_line.line3 ?? "";
  // Without a connection the last known track stays up, marked as such.
  const icon = !isConnected ? Icon.WifiDisabled : isPlaying(zone) ? Icon.Pause : Icon.Play;

  const action = (name: string, icon: Icon, command: Control, key?: "arrowLeft" | "arrowRight") => (
    <Action
      title={name}
      icon={icon}
      shortcut={key && { modifiers: ["opt"], key }}
      onAction={() => control(command).catch(showFailure)}
    />
  );

  const actions =
    isConnected && zone && playing ? (
      <ActionPanel>
        {action("Play or Pause", isPlaying(zone) ? Icon.Pause : Icon.Play, "playpause")}
        {zone.is_previous_allowed === false ? null : action("Previous Track", Icon.Rewind, "previous", "arrowLeft")}
        {zone.is_next_allowed === false ? null : action("Next Track", Icon.Forward, "next", "arrowRight")}
      </ActionPanel>
    ) : !isConnected ? (
      <ActionPanel>
        <Action title="Connect to Roon" icon={Icon.Link} onAction={connect} />
      </ActionPanel>
    ) : (
      <ActionPanel>
        <Action title="Select Zone" icon={Icon.Speaker} onAction={() => open("select-zone")} />
      </ActionPanel>
    );

  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      {playing ? (
        <>
          {/* The icon is the play button: a click on the card runs the first action, Play or Pause. */}
          <Widget.List.Item title={work} subtitle={movement} icon={icon} />
          {artist ? <Widget.List.Item title={INDENT} subtitle={artist} /> : null}
          {album ? <Widget.List.Item title={INDENT} subtitle={album} /> : null}
        </>
      ) : null}
      <Widget.EmptyState {...empty} />
    </Widget.List>
  );
}
