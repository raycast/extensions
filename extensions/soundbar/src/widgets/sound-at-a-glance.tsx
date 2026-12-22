import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useSoundBar } from "../lib/live";
import { batteryParts, batteryText, chargeColor, micColor, mutedColor, percent, tint } from "../lib/look";
import { openMixer } from "../lib/soundbar";
import { Devices, Status } from "../lib/types";
import { RetryAction, actor, emptyFor, show } from "../lib/widget";

/** Where the Mac plays and how loud, the microphone, how many apps are playing, and the headphones' battery. */
export default function SoundAtAGlanceWidget() {
  const { data: s, error, isLoading, revalidate } = useSoundBar<Status>(["status"], 3_000);
  const {
    data: devices,
    isLoading: devicesLoading,
    isStale: batteryStale,
    revalidate: readDevices,
  } = useSoundBar<Devices>(["devices"], 30_000);
  const retry = () => {
    revalidate();
    readDevices();
  };
  const empty = (!s && emptyFor(error)) || { title: "No sound devices", subtitle: "SoundBar found nothing to play on" };
  const stale = Boolean(error && s);
  const act = actor(revalidate);
  const output = s?.output;
  const input = s?.input;
  const playing = (s?.apps ?? []).filter((app) => app.playing);
  const headphones =
    (devices?.outputs ?? []).find((device) => device.battery && device.is_mac_output) ??
    (devices?.outputs ?? []).find((device) => device.battery);
  const worn = batteryParts(headphones?.battery).filter((part) => part.title !== "Case");
  const charge = worn.length ? Math.min(...worn.map((part) => part.percent)) : undefined;
  const actions = (first?: React.ReactNode) => (
    <ActionPanel>
      {first}
      <Action title="Show Volume Mixer" icon={Icon.List} onAction={show("mixer")} />
      <Action title="Switch Output Device" icon={Icon.Headphones} onAction={show("output")} />
      <Action title="Open SoundBar" icon={Icon.AppWindow} onAction={openMixer} />
    </ActionPanel>
  );
  return (
    <Widget.Stats isLoading={isLoading || devicesLoading} actions={actions(<RetryAction onRetry={retry} />)}>
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {output && (
        <Widget.Stats.Item
          id="output"
          title={output.devices.length > 1 ? `${output.devices.length} devices` : (output.device ?? "Output")}
          value={output.muted ? "Muted" : percent(output.volume_percent)}
          fraction={output.muted ? 0 : output.volume_percent === null ? undefined : output.volume_percent / 100}
          color={output.muted ? mutedColor() : tint()}
          isStale={stale}
          tooltip="The Mac’s volume"
          actions={actions(
            <Action
              title={output.muted ? "Unmute the Mac" : "Mute the Mac"}
              icon={output.muted ? Icon.SpeakerOn : Icon.SpeakerOff}
              onAction={() => act(["volume", output.muted ? "unmute" : "mute"])}
            />,
          )}
        />
      )}
      {input && (
        <Widget.Stats.Item
          id="microphone"
          title={input.device ?? "Microphone"}
          value={input.muted ? "Muted" : input.volume_percent === null ? "On" : percent(input.volume_percent)}
          fraction={input.muted ? 0 : input.volume_percent === null ? undefined : input.volume_percent / 100}
          color={input.muted ? mutedColor() : micColor()}
          isStale={stale}
          tooltip="The microphone’s input level"
          actions={actions(
            <Action
              title={input.muted ? "Unmute the Microphone" : "Mute the Microphone"}
              icon={input.muted ? Icon.Microphone : Icon.MicrophoneDisabled}
              onAction={() => act(["mic", input.muted ? "unmute" : "mute"])}
            />,
          )}
        />
      )}
      {s && (
        <Widget.Stats.Item
          id="playing"
          title={playing.length === 1 ? "App playing" : "Apps playing"}
          value={String(playing.length)}
          isStale={stale}
          tooltip={playing.length ? playing.map((app) => app.name).join(", ") : "Nothing is playing"}
          actions={actions()}
        />
      )}
      {headphones && charge !== undefined && (
        <Widget.Stats.Item
          id="battery"
          title={headphones.name}
          value={`${Math.round(charge)}%`}
          fraction={charge / 100}
          color={chargeColor(charge)}
          tooltip={batteryStale ? `${batteryText(headphones)}, last reading` : batteryText(headphones)}
          isStale={stale || batteryStale}
          actions={actions()}
        />
      )}
    </Widget.Stats>
  );
}
