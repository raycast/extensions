import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useSoundBar } from "../lib/live";
import { micColor, mutedColor, percent } from "../lib/look";
import { Status } from "../lib/types";
import { OpenSoundBarAction, RetryAction, actor, emptyFor, show } from "../lib/widget";

/** The Mac's microphone: which one, its input level, and mute for every app a click away. */
export default function MicrophoneWidget() {
  const { data, error, isLoading, revalidate } = useSoundBar<Status>(["status"], 3_000);
  const act = actor(revalidate);
  const input = data?.input;
  const empty = (!data && emptyFor(error)) || { title: "No microphone", subtitle: "Connect one to see it here" };
  const actions = (
    <ActionPanel>
      {input && (
        <Action
          title={input.muted ? "Unmute the Microphone" : "Mute the Microphone"}
          icon={input.muted ? Icon.Microphone : Icon.MicrophoneDisabled}
          onAction={() => act(["mic", input.muted ? "unmute" : "mute"])}
        />
      )}
      <Action title="Switch Microphone" icon={Icon.Switch} onAction={show("input")} />
      <RetryAction onRetry={revalidate} />
      <OpenSoundBarAction />
    </ActionPanel>
  );
  return (
    <Widget.Gauges isLoading={isLoading} variant={Widget.Gauges.Variant.Ring} actions={actions}>
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {input?.device && (
        <Widget.Gauges.Item
          id="microphone"
          title="Microphone"
          subtitle={input.device}
          value={input.muted ? "Muted" : input.volume_percent === null ? "On" : percent(input.volume_percent)}
          fraction={input.muted ? 0 : input.volume_percent === null ? 1 : input.volume_percent / 100}
          icon={{
            source: input.muted ? Icon.MicrophoneDisabled : Icon.Microphone,
            tintColor: input.muted ? mutedColor() : micColor(),
          }}
          color={input.muted ? mutedColor() : micColor()}
          isStale={Boolean(error && data)}
          tooltip={input.muted ? "No app hears the microphone" : "Input level"}
          actions={actions}
        />
      )}
    </Widget.Gauges>
  );
}
