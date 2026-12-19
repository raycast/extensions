import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { CliMissingError, formatDuration, INSTALL_HINT, NotRunningError, thumbnail, watchUrl } from "../lib/cli";
import { describeError, EMBER, openSetRadioApp, sr, titleOf } from "../lib/setradio";
import { useStation } from "../lib/station";

export default function UpNext() {
  const st = useStation({ pollMs: 15000, queueLimit: 12 });
  const s = st.status;
  const items = st.error ? [] : st.queue;

  const empty =
    st.error instanceof NotRunningError
      ? { title: "SetRadio not running", subtitle: "Press Enter to start it." }
      : st.error instanceof CliMissingError
        ? { title: "SetRadio isn't installed", subtitle: INSTALL_HINT }
        : st.error
          ? { title: "Can't reach SetRadio", subtitle: describeError(st.error) }
          : { title: "Queue is empty", subtitle: "SetRadio is fetching more sets." };

  return (
    <Widget.List
      isLoading={st.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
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
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {items.map((q, i) => (
        <Widget.List.Item
          key={q.id}
          id={q.id}
          icon={{ source: thumbnail(q.id), fallback: "extension-icon.png" }}
          title={titleOf(q)}
          subtitle={i === 0 ? { value: "Up next", color: EMBER } : q.channel}
          accessories={[
            { text: formatDuration(q.duration_s), icon: Icon.Clock },
            ...(i === 0 && s ? [{ text: `${s.cached_hours} h cached`, icon: Icon.Download }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Play Now"
                icon={Icon.Play}
                onAction={() =>
                  st.act(async () => {
                    // move + skip: `playnow` would also make it a loved seed
                    if (q.index > 0) await sr("move", [q.id, 0]);
                    st.apply(await sr("skip"));
                  })
                }
              />
              <Action.OpenInBrowser title="Open on YouTube" url={watchUrl(q.id)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
