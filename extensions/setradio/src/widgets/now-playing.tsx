import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { CliMissingError, INSTALL_HINT, NotRunningError, thumbnail, watchUrl } from "../lib/cli";
import { describeError, EMBER, openSetRadioApp, sr, titleOf } from "../lib/setradio";
import { useStation } from "../lib/station";

/** The widget clips long titles, and the channel is already on the second line: drop it from the title. */
function shortTitle(title: string, channel?: string): string {
  if (!channel) return title;
  const esc = channel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const short = title.replace(new RegExp(`^\\s*${esc}\\s*[-–—:|•]\\s*`, "i"), "").trim();
  return short || title;
}

export default function NowPlaying() {
  const st = useStation({ pollMs: 5000, queueLimit: 1 });
  const s = st.status;
  const cur = st.error ? undefined : s?.current;
  const next = st.queue[0];

  const empty =
    st.error instanceof NotRunningError
      ? { title: "SetRadio not running", subtitle: "Press Enter to start it." }
      : st.error instanceof CliMissingError
        ? { title: "SetRadio isn't installed", subtitle: INSTALL_HINT }
        : st.error
          ? { title: "Can't reach SetRadio", subtitle: describeError(st.error) }
          : { title: "Nothing playing", subtitle: s?.waiting_for_download ? "Downloading the next set…" : undefined };

  const actions = (
    <ActionPanel>
      {st.error instanceof NotRunningError ? (
        <Action
          title="Open SetRadio"
          icon={Icon.Play}
          onAction={async () => {
            await openSetRadioApp();
            setTimeout(st.reload, 2000);
          }}
        />
      ) : (
        <Action
          title="Show Queue"
          icon={Icon.List}
          onAction={() => launchCommand({ name: "setradio", type: LaunchType.UserInitiated })}
        />
      )}
      {cur && (
        <Action
          title={cur.loved ? "Loved" : "Love"}
          icon={{ source: Icon.Heart, tintColor: EMBER }}
          onAction={() =>
            st.act(async () => {
              await sr("love");
              st.reload();
            })
          }
        />
      )}
      {next && (
        <Action
          title={`Skip to ${titleOf(next)}`}
          icon={Icon.Forward}
          onAction={() => st.act(async () => st.apply(await sr("skip")))}
        />
      )}
      {cur && <Action.OpenInBrowser title="Open on YouTube" url={watchUrl(cur.id)} />}
      {s && !st.error && (
        <Action
          title={`Refill Cache (${s.cached_hours} Hours Cached)`}
          icon={Icon.Download}
          onAction={() => st.act(async () => st.apply(await sr("refill")))}
        />
      )}
    </ActionPanel>
  );

  return (
    <Widget.Media
      isLoading={st.isLoading}
      media={
        s && cur
          ? {
              title: shortTitle(titleOf(cur), cur.channel),
              artist: cur.channel,
              artwork: { source: thumbnail(cur.id), fallback: "extension-icon.png" },
              // No duration: sets run for hours, so the progress bar only wastes space.
              position: cur.position_s,
              observedAt: st.observedAt,
              isPlaying: s.playing,
              appIcon: "extension-icon.png",
            }
          : undefined
      }
      onTogglePlayback={cur ? () => st.act(async () => st.apply(await sr("toggle"))) : undefined}
      onNext={cur ? () => st.act(async () => st.apply(await sr("skip"))) : undefined}
      actions={actions}
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.Media>
  );
}
