import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useSoundBar } from "../lib/live";
import { appIcon, mutedColor, percent, tint, useApps } from "../lib/look";
import { openMixer } from "../lib/soundbar";
import { Status } from "../lib/types";
import { RetryAction, actor, emptyFor, show } from "../lib/widget";

/** The apps playing sound now, each app's icon in a ring filled to its volume, and mute a click away. */
export default function AppsPlayingWidget() {
  const { data, error, isLoading, revalidate } = useSoundBar<Status>(["status"], 3_000);
  const apps = useApps();
  const playing = (data?.apps ?? []).filter((app) => app.playing).slice(0, 12);
  const empty = (!data && emptyFor(error)) || {
    title: "Nothing is playing",
    subtitle: "Apps show here while they play",
  };
  const act = actor(revalidate);
  const stale = Boolean(error && data);
  return (
    <Widget.Gauges
      isLoading={isLoading || apps.isLoading}
      variant={Widget.Gauges.Variant.Ring}
      actions={
        <ActionPanel>
          <Action title="Show Volume Mixer" icon={Icon.List} onAction={show("mixer")} />
          <Action title="Open SoundBar" icon={Icon.AppWindow} onAction={openMixer} />
          <RetryAction onRetry={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {playing.map((app) => (
        <Widget.Gauges.Item
          key={app.id}
          id={app.id}
          title={app.name}
          subtitle={app.name}
          value={app.muted ? "Muted" : percent(app.volume_percent)}
          fraction={app.muted ? 0 : Math.min(1, app.volume_percent / 100)}
          icon={appIcon(app, apps.paths)}
          color={app.muted ? mutedColor() : tint()}
          isStale={stale}
          tooltip={[
            app.volume_percent > 100 ? "Boosted past its own volume" : undefined,
            app.equalizer ? `Equalizer: ${app.equalizer}` : undefined,
            app.outputs.length ? `Plays on ${app.outputs.join(", ")}` : undefined,
          ]
            .filter(Boolean)
            .join(" · ")}
          actions={
            <ActionPanel>
              <Action
                title={app.muted ? `Unmute ${app.name}` : `Mute ${app.name}`}
                icon={app.muted ? Icon.SpeakerOn : Icon.SpeakerOff}
                onAction={() => act([app.muted ? "unmute" : "mute", app.id])}
              />
              <Action title="Turn up" icon={Icon.SpeakerUp} onAction={() => act(["up", app.id])} />
              <Action title="Turn Down" icon={Icon.SpeakerDown} onAction={() => act(["down", app.id])} />
              <Action title="Show Volume Mixer" icon={Icon.List} onAction={show("mixer")} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.Gauges>
  );
}
