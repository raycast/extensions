import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Form,
  Icon,
  LaunchType,
  List,
  Toast,
  closeMainWindow,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useState } from "react";
import { UnifiedDeviceRecord, resolveActiveTv } from "./core/device-registry";
import { formatDuration, openUrlOrMediaOnTv } from "./core/router";
import { safeLaunchCommand } from "./core/safe-launch";
import { getActiveBrowserMediaTab, pauseBrowserTab } from "./macos/browser-bridge";
import {
  isLikelyYouTubeUrl,
  normalizeYouTubeInput,
  parseYouTubeTimestamp,
} from "./protocols/youtube-lounge/lounge-client";

function PlayAtTimestampForm(props: { urlOrQuery: string; tv?: UnifiedDeviceRecord; defaultTimestamp?: string }) {
  const { pop } = useNavigation();
  const [timestampInput, setTimestampInput] = useState(props.defaultTimestamp ?? "");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const startSec = parseYouTubeTimestamp(timestampInput);
    if (timestampInput.trim() && !startSec) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid timestamp",
        message: "Enter seconds (e.g. 95) or h/m/s format (e.g. 12m30s or 1h05m).",
      });
      return;
    }

    setSubmitting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Opening YouTube on TV…" });
    try {
      const res = await openUrlOrMediaOnTv(props.urlOrQuery, {
        forceStartSeconds: startSec,
        targetTv: props.tv,
      });
      toast.style = Toast.Style.Success;
      toast.title = res.summary;
      pop();
      await closeMainWindow();
    } catch (err) {
      await showFailureToast(err, { title: "YouTube playback failed" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle="Play YouTube Video at Timestamp"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Play on TV" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="YouTube URL" text={props.urlOrQuery} />
      <Form.TextField
        id="timestamp"
        title="Start Timestamp"
        placeholder="e.g. 1m30s, 2h10m05s, or 90"
        value={timestampInput}
        onChange={setTimestampInput}
      />
    </Form>
  );
}

export default function YouTubeQueueCommand() {
  const [query, setQuery] = useState("");

  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const [tv, clipRaw, browserTab] = await Promise.all([
      resolveActiveTv(),
      Clipboard.readText().catch(() => undefined),
      getActiveBrowserMediaTab().catch(() => undefined),
    ]);
    const clipboardUrl = clipRaw && isLikelyYouTubeUrl(clipRaw) ? clipRaw.trim() : undefined;
    const browserYouTubeTab = browserTab && isLikelyYouTubeUrl(browserTab.url) ? browserTab : undefined;
    return { tv, clipboardUrl, browserYouTubeTab };
  });

  const activeTv = data?.tv;
  const clipboardUrl = data?.clipboardUrl;
  const browserYouTubeTab = data?.browserYouTubeTab;

  const handleOpenOnTv = useCallback(
    async (urlOrInput: string, startSeconds?: number) => {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Opening YouTube on TV…" });
      try {
        const res = await openUrlOrMediaOnTv(urlOrInput, {
          forceStartSeconds: startSeconds,
          targetTv: activeTv,
        });
        toast.style = Toast.Style.Success;
        toast.title = res.summary;
        await closeMainWindow();
      } catch (err) {
        await showFailureToast(err, { title: "YouTube action failed" });
      }
    },
    [activeTv]
  );

  if (error && !activeTv) {
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Could Not Load Active TV"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.RotateAntiClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (!isLoading && !activeTv) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Monitor}
          title="No Android TV Paired Yet"
          description="Pair your Android TV or Google TV first to send YouTube videos, timestamps, and searches."
          actions={
            <ActionPanel>
              <Action
                title="Pair & Manage Android TVs"
                icon={Icon.Key}
                onAction={() => safeLaunchCommand({ name: "manage-tvs", type: LaunchType.UserInitiated })}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const trimmed = query.trim();
  const parsedDirectUrl = trimmed && isLikelyYouTubeUrl(trimmed) ? normalizeYouTubeInput(trimmed) : undefined;

  return (
    <List
      filtering={false}
      isLoading={isLoading}
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder={
        activeTv
          ? `Paste a YouTube video/playlist URL or type a search query for ${activeTv.name}…`
          : "Paste YouTube URL or type search query…"
      }
    >
      {parsedDirectUrl && (
        <List.Section title="Direct YouTube Target">
          <List.Item
            title={
              parsedDirectUrl.videoId
                ? `Play Video ${parsedDirectUrl.videoId}${
                    parsedDirectUrl.startSeconds ? ` (at ${formatDuration(parsedDirectUrl.startSeconds)})` : ""
                  }`
                : parsedDirectUrl.kind === "playlist"
                  ? `Open Playlist ${parsedDirectUrl.listId ?? ""}`
                  : "Open YouTube Link on TV"
            }
            subtitle={parsedDirectUrl.canonicalHttpsUrl}
            icon={{ source: Icon.PlayFilled, tintColor: Color.Red }}
            actions={
              <ActionPanel>
                <Action
                  title="Play Now on TV"
                  icon={Icon.Play}
                  onAction={() => handleOpenOnTv(trimmed, parsedDirectUrl.startSeconds)}
                />
                {parsedDirectUrl.videoId && (
                  <Action.Push
                    title="Play from Custom Timestamp…"
                    icon={Icon.Clock}
                    target={
                      <PlayAtTimestampForm
                        urlOrQuery={trimmed}
                        tv={activeTv}
                        defaultTimestamp={parsedDirectUrl.startSeconds ? String(parsedDirectUrl.startSeconds) : ""}
                      />
                    }
                  />
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {trimmed.length > 0 && !parsedDirectUrl && (
        <List.Section title="Search YouTube on TV">
          <List.Item
            title={`Search "${trimmed}" on ${activeTv?.name ?? "TV"}`}
            subtitle="Opens the native YouTube / SmartTube search results view directly on your TV"
            icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Red }}
            actions={
              <ActionPanel>
                <Action
                  title="Search on TV Screen"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => handleOpenOnTv(trimmed)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {browserYouTubeTab && (
        <List.Section title={`Active YouTube Tab in ${browserYouTubeTab.browserName}`}>
          <List.Item
            title={browserYouTubeTab.title || "Hand Off Browser YouTube Video"}
            subtitle={
              browserYouTubeTab.currentTimeSeconds
                ? `Resume at ${formatDuration(browserYouTubeTab.currentTimeSeconds)} • ${browserYouTubeTab.url}`
                : browserYouTubeTab.url
            }
            icon={{ source: Icon.Globe, tintColor: Color.Red }}
            accessories={[
              ...(browserYouTubeTab.currentTimeSeconds
                ? [{ tag: { value: formatDuration(browserYouTubeTab.currentTimeSeconds), color: Color.Green } }]
                : []),
              { tag: { value: browserYouTubeTab.browserName, color: Color.Blue } },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Hand off Tab to TV"
                  icon={Icon.Play}
                  onAction={async () => {
                    const toast = await showToast({
                      style: Toast.Style.Animated,
                      title: `Beaming from ${browserYouTubeTab.browserName}…`,
                    });
                    try {
                      const res = await openUrlOrMediaOnTv(browserYouTubeTab.url, {
                        forceStartSeconds: browserYouTubeTab.currentTimeSeconds,
                        targetTv: activeTv,
                      });
                      await pauseBrowserTab(browserYouTubeTab).catch(() => undefined);
                      toast.style = Toast.Style.Success;
                      toast.title = res.summary;
                      await closeMainWindow();
                    } catch (err) {
                      await showFailureToast(err, { title: "Browser handoff failed" });
                    }
                  }}
                />
                <Action.Push
                  title="Play from Custom Timestamp…"
                  icon={Icon.Clock}
                  target={
                    <PlayAtTimestampForm
                      urlOrQuery={browserYouTubeTab.url}
                      tv={activeTv}
                      defaultTimestamp={
                        browserYouTubeTab.currentTimeSeconds ? String(browserYouTubeTab.currentTimeSeconds) : ""
                      }
                    />
                  }
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {clipboardUrl && clipboardUrl !== browserYouTubeTab?.url && (
        <List.Section title="Detected in Mac Clipboard">
          <List.Item
            title="Play YouTube URL from Clipboard"
            subtitle={clipboardUrl}
            icon={{ source: Icon.Clipboard, tintColor: Color.Red }}
            accessories={[{ tag: { value: "Clipboard", color: Color.Blue } }]}
            actions={
              <ActionPanel>
                <Action
                  title="Play Clipboard Video Now"
                  icon={Icon.Play}
                  onAction={() => handleOpenOnTv(clipboardUrl)}
                />
                <Action.Push
                  title="Play from Custom Timestamp…"
                  icon={Icon.Clock}
                  target={<PlayAtTimestampForm urlOrQuery={clipboardUrl} tv={activeTv} />}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {!trimmed && !browserYouTubeTab && !clipboardUrl && (
        <List.EmptyView
          icon={{ source: Icon.Video, tintColor: Color.Red }}
          title="Play or Search YouTube on Your TV"
          description="Type any search query above, paste a YouTube video/Shorts/playlist URL (including ?t= timestamps), or open a YouTube tab in your browser for 1-key handoff."
        />
      )}
    </List>
  );
}
