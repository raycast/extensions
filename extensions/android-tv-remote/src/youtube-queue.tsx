import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Form,
  Icon,
  List,
  Toast,
  closeMainWindow,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { UnifiedDeviceRecord, resolveActiveTv, upsertPairedTv } from "./core/device-registry";
import { formatDuration, openUrlOrMediaOnTv } from "./core/router";
import {
  LoungeQueueAction,
  YouTubeSearchResult,
  autoDiscoverYouTubeScreenId,
  isLikelyYouTubeUrl,
  normalizeYouTubeInput,
  pairYouTubeTvCode,
  searchYouTubeVideos,
} from "./protocols/youtube-lounge/lounge-client";

function LinkYouTubeCodeForm(props: { tv: UnifiedDeviceRecord; onLinked: (updated: UnifiedDeviceRecord) => void }) {
  const { pop } = useNavigation();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLink() {
    setLoading(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Linking YouTube TV Code…" });
    try {
      const res = await pairYouTubeTvCode(code);
      const updated: UnifiedDeviceRecord = {
        ...props.tv,
        loungeScreenId: res.screenId,
      };
      await upsertPairedTv(updated, false);
      toast.style = Toast.Style.Success;
      toast.title = "Linked YouTube Queue";
      toast.message = res.screenName ?? props.tv.name;
      props.onLinked(updated);
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not link TV Code";
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={loading}
      navigationTitle="Link YouTube or SmartTube TV Code"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Link TV Queue" icon={Icon.Link} onSubmit={handleLink} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Zero-ADB Queue & Timestamp Control"
        text="Open YouTube (or SmartTube) on your TV → Settings → Link with TV code, then type the 12-digit numeric code below. Once linked, you can Add to Queue and Play Next without interrupting videos."
      />
      <Form.TextField
        id="code"
        title="12-Digit TV Code"
        placeholder="e.g. 123 456 789 012"
        value={code}
        onChange={setCode}
      />
    </Form>
  );
}

export default function YouTubeQueueCommand() {
  const [activeTv, setActiveTv] = useState<UnifiedDeviceRecord | undefined>();
  const [query, setQuery] = useState("");
  const [clipboardUrl, setClipboardUrl] = useState<string | undefined>();
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    (async () => {
      const [tv, clip] = await Promise.all([resolveActiveTv(), Clipboard.readText()]);
      setActiveTv(tv);
      if (clip && isLikelyYouTubeUrl(clip)) {
        setClipboardUrl(clip.trim());
      }
    })();
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || isLikelyYouTubeUrl(trimmed) || trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      const items = await searchYouTubeVideos(trimmed, 14);
      if (!cancelled) {
        setResults(items);
        setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const handleDispatch = useCallback(
    async (urlOrInput: string, queueAction: LoungeQueueAction, closeOnSuccess = true) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title:
          queueAction === "add_to_queue"
            ? "Adding to TV Queue…"
            : queueAction === "play_next"
              ? "Queueing Play Next…"
              : "Playing on TV…",
      });
      try {
        const res = await openUrlOrMediaOnTv(urlOrInput, {
          queueAction,
          targetTv: activeTv,
        });
        setActiveTv(res.tv);
        toast.style = Toast.Style.Success;
        toast.title = res.summary;
        if (closeOnSuccess && queueAction === "play_now") {
          await closeMainWindow();
        }
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "YouTube action failed";
        toast.message = err instanceof Error ? err.message : String(err);
      }
    },
    [activeTv]
  );

  const handleAutoDiscoverLounge = useCallback(async () => {
    if (!activeTv) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Auto-linking YouTube on TV…" });
    const screenId = await autoDiscoverYouTubeScreenId(activeTv.endpoints.ip, activeTv.endpoints.castPort, true);
    if (screenId) {
      const updated = { ...activeTv, loungeScreenId: screenId };
      await upsertPairedTv(updated, false);
      setActiveTv(updated);
      toast.style = Toast.Style.Success;
      toast.title = "Linked YouTube Lounge Queue";
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = "Auto-link unavailable";
      toast.message = "Use 'Link with 12-Digit TV Code' (also works with SmartTube)";
    }
  }, [activeTv]);

  const parsedDirectUrl = isLikelyYouTubeUrl(query) ? normalizeYouTubeInput(query) : undefined;

  return (
    <List
      isLoading={searching}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder={
        activeTv ? `Search YouTube or paste a video/playlist URL for ${activeTv.name}…` : "Search YouTube or paste URL…"
      }
    >
      {parsedDirectUrl && (
        <List.Section title="Direct YouTube URL">
          <List.Item
            title={
              parsedDirectUrl.videoId
                ? `Video ${parsedDirectUrl.videoId}${
                    parsedDirectUrl.startSeconds ? ` (at ${formatDuration(parsedDirectUrl.startSeconds)})` : ""
                  }`
                : parsedDirectUrl.canonicalHttpsUrl
            }
            subtitle={parsedDirectUrl.canonicalHttpsUrl}
            icon={{ source: Icon.PlayFilled, tintColor: Color.Red }}
            actions={
              <ActionPanel>
                <Action
                  title="Play Now on TV"
                  icon={Icon.Play}
                  onAction={() => handleDispatch(query, "play_now", true)}
                />
                {parsedDirectUrl.videoId && (
                  <>
                    <Action
                      title="Add to TV Queue"
                      icon={Icon.Plus}
                      shortcut={{ modifiers: ["cmd"], key: "return" }}
                      onAction={() => handleDispatch(query, "add_to_queue", false)}
                    />
                    <Action
                      title="Play Next on TV"
                      icon={Icon.Forward}
                      shortcut={{ modifiers: ["opt"], key: "return" }}
                      onAction={() => handleDispatch(query, "play_next", false)}
                    />
                  </>
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {!query.trim() && clipboardUrl && (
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
                  onAction={() => handleDispatch(clipboardUrl, "play_now", true)}
                />
                <Action
                  title="Add Clipboard Video to TV Queue"
                  icon={Icon.Plus}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  onAction={() => handleDispatch(clipboardUrl, "add_to_queue", false)}
                />
                <Action
                  title="Play Next on TV"
                  icon={Icon.Forward}
                  shortcut={{ modifiers: ["opt"], key: "return" }}
                  onAction={() => handleDispatch(clipboardUrl, "play_next", false)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {results.length > 0 && (
        <List.Section title="YouTube Search Results" subtitle={`${results.length} videos`}>
          {results.map((item) => {
            const watchUrl = `https://www.youtube.com/watch?v=${item.videoId}`;
            return (
              <List.Item
                key={item.videoId}
                title={item.title}
                subtitle={item.channelTitle}
                icon={item.thumbnailUrl ? { source: item.thumbnailUrl } : Icon.Video}
                accessories={[
                  ...(item.viewCountText ? [{ text: item.viewCountText }] : []),
                  ...(item.durationText ? [{ tag: item.durationText }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Play Now on TV"
                      icon={Icon.Play}
                      onAction={() => handleDispatch(watchUrl, "play_now", true)}
                    />
                    <Action
                      title="Add to TV Queue"
                      icon={Icon.Plus}
                      shortcut={{ modifiers: ["cmd"], key: "return" }}
                      onAction={() => handleDispatch(watchUrl, "add_to_queue", false)}
                    />
                    <Action
                      title="Play Next on TV"
                      icon={Icon.Forward}
                      shortcut={{ modifiers: ["opt"], key: "return" }}
                      onAction={() => handleDispatch(watchUrl, "play_next", false)}
                    />
                    <Action
                      title="Open Search Results Grid on TV"
                      icon={Icon.MagnifyingGlass}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
                      onAction={() => handleDispatch(query, "play_now", true)}
                    />
                    {activeTv && (
                      <Action.Push
                        title="Link with 12-Digit TV Code (YouTube / SmartTube)"
                        icon={Icon.Link}
                        shortcut={{ modifiers: ["cmd"], key: "l" }}
                        target={<LinkYouTubeCodeForm tv={activeTv} onLinked={setActiveTv} />}
                      />
                    )}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      <List.Section title="YouTube TV Queue Connection">
        {query.trim() && !parsedDirectUrl && (
          <List.Item
            title={`Search "${query.trim()}" Directly on TV Screen`}
            subtitle="Opens the native YouTube TV search results view"
            icon={Icon.MagnifyingGlass}
            actions={
              <ActionPanel>
                <Action
                  title="Search on TV Screen"
                  icon={Icon.MagnifyingGlass}
                  onAction={() => handleDispatch(query.trim(), "play_now", true)}
                />
              </ActionPanel>
            }
          />
        )}

        {activeTv && (
          <>
            <List.Item
              title={
                activeTv.loungeScreenId
                  ? `YouTube Queue Linked (${activeTv.name})`
                  : `Link ${activeTv.name} for Queue & Play Next`
              }
              subtitle={
                activeTv.loungeScreenId
                  ? "Add to Queue, Play Next, and exact timestamps enabled"
                  : "Auto-link Official YouTube or enter a 12-digit SmartTube / YouTube TV Code"
              }
              icon={{
                source: activeTv.loungeScreenId ? Icon.CheckCircle : Icon.Link,
                tintColor: activeTv.loungeScreenId ? Color.Green : Color.Yellow,
              }}
              actions={
                <ActionPanel>
                  <Action
                    title="Auto-Link Official YouTube Via Cast"
                    icon={Icon.Wifi}
                    onAction={handleAutoDiscoverLounge}
                  />
                  <Action.Push
                    title="Link with 12-Digit TV Code (YouTube / SmartTube)"
                    icon={Icon.Key}
                    target={<LinkYouTubeCodeForm tv={activeTv} onLinked={setActiveTv} />}
                  />
                </ActionPanel>
              }
            />
          </>
        )}
      </List.Section>
    </List>
  );
}
