import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import useTautulli from "../hooks/useTautulli";
import { Stream } from "../types";
import {
  capitalizeEachWord,
  getPlexUrlOfTitle,
  preferences,
  streamStateIcon,
  streamTypeIcon,
  videoDecision,
} from "../utils";

// Widgets can't show a toast on their own, so the card shows the error instead.
const ignoreError = () => {};

// The widget template shows 12 items at most.
const MAX_STREAMS = 12;

export default function ActiveStreams() {
  const { isLoading, error, revalidate, serverId, sessions } = useTautulli({ onError: ignoreError });

  // After a failed request, the last known sessions may have ended, so show the error instead.
  const streams = error ? [] : sessions.slice(0, MAX_STREAMS);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="View All Streams"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "view-tautulli-streams", type: LaunchType.UserInitiated })}
          />
          <Action.OpenInBrowser title="Open Tautulli" url={preferences.tautulliUrl} />
          <Action title="Reload Streams" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load streams" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No active streams" subtitle="Nobody is watching right now" />
      )}
      {streams.map((stream) => (
        <Widget.List.Item
          key={stream.session_key}
          id={stream.session_key}
          icon={{ value: streamStateIcon(stream.state), tooltip: capitalizeEachWord(stream.state) }}
          title={stream.full_title}
          subtitle={stream.user}
          accessories={[
            { text: progressText(stream), tooltip: "Progress" },
            {
              icon: streamTypeIcon(stream.stream_video_decision),
              tooltip: capitalizeEachWord(videoDecision(stream.stream_video_decision)),
            },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Tautulli" url={preferences.tautulliUrl} />
              {!!serverId && (
                <Action.OpenInBrowser title="Open in Plex" url={getPlexUrlOfTitle(serverId, stream.rating_key)} />
              )}
              <Action.CopyToClipboard title="Copy Title" content={stream.full_title} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

function progressText(stream: Stream) {
  return stream.live ? "Live" : `${stream.progress_percent}%`;
}
