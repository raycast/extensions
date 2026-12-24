import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  LaunchProps,
  List,
} from "@raycast/api";
import { showFailureToast, useCachedState, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { searchEntries } from "./history";
import {
  addToHistory,
  clearHistory,
  findVideoId,
  getSegments,
  preferredLanguages,
  readHistory,
  removeFromHistory,
} from "./input";
import { searchSegments } from "./search";
import {
  BlockedError,
  clock,
  fetchVideo,
  pickTrack,
  type Segment,
  toParagraphs,
  toSrt,
  toText,
  toTimestampedText,
  type Video,
  videoIdFromLink,
} from "./youtube";

/** A search for a common word in a long video can match thousands of lines. */
const MAX_MATCHES = 200;

export default function Command(props: LaunchProps<{ arguments: Arguments.ViewTranscript }>) {
  const typed = props.arguments.url;
  // Typed text that is not a link becomes a history search, so it needs no error message.
  const { data: id, isLoading } = usePromise(findVideoId, [typed], { onError: () => undefined });

  if (id) return <Transcript id={id} />;
  if (isLoading) return <Detail isLoading />;
  return <History initialSearch={typed} />;
}

function History({ initialSearch = "" }: { initialSearch?: string }) {
  const [search, setSearch] = useState(initialSearch);
  const { data: entries = [], isLoading, revalidate } = usePromise(readHistory);
  const linkedId = videoIdFromLink(search);

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Paste a YouTube link or search your history"
    >
      <List.EmptyView
        icon={Icon.Text}
        title={search ? "Nothing found" : "No transcripts yet"}
        description={search ? "Paste a YouTube link to get a new transcript." : "Paste a YouTube link to get started."}
      />
      {linkedId ? (
        <List.Item
          icon={Icon.Text}
          title="Get Transcript"
          subtitle={search.trim()}
          actions={
            <ActionPanel>
              <Action.Push
                title="Get Transcript"
                icon={Icon.Text}
                target={<Transcript id={linkedId} pushed />}
                onPop={() => {
                  setSearch("");
                  revalidate();
                }}
              />
            </ActionPanel>
          }
        />
      ) : (
        searchEntries(entries, search).map(({ id, title, channel, openedAt }) => (
          <List.Item
            key={id}
            icon={Icon.Video}
            title={title}
            subtitle={channel}
            accessories={[{ date: new Date(openedAt) }]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.Push
                    title="View Transcript"
                    icon={Icon.Text}
                    target={<Transcript id={id} pushed />}
                    onPop={revalidate}
                  />
                  <Action.OpenInBrowser
                    title="Open in YouTube"
                    icon={Icon.Video}
                    url={videoUrl(id)}
                    shortcut={Keyboard.Shortcut.Common.Open}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Remove from History"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      await removeFromHistory(id);
                      revalidate();
                    }}
                  />
                  <Action
                    title="Clear History"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.RemoveAll}
                    onAction={async () => {
                      const confirmed = await confirmAlert({
                        title: "Clear transcript history?",
                        message: "This also deletes the transcripts saved on this Mac.",
                        icon: Icon.Trash,
                        primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
                      });
                      if (!confirmed) return;
                      await clearHistory();
                      revalidate();
                    }}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

/** Raycast shows the command title on the first screen, so only a pushed transcript sets its own. */
function Transcript({ id, pushed = false }: { id: string; pushed?: boolean }) {
  const [trackId, setTrackId] = useState<string>();
  // Remembered, so the next transcript opens the same way.
  const [showTimestamps, setShowTimestamps] = useCachedState("showTimestamps", false);
  const onError = async (error: Error) => {
    await showFailureToast(error, { title: "Could not get transcript" });
  };
  const video = usePromise(fetchVideo, [id], { onError });
  const track =
    video.data && (video.data.tracks.find((t) => t.id === trackId) ?? pickTrack(video.data, preferredLanguages()));
  const transcript = usePromise(
    async (videoId: string, selectedId?: string) => {
      const selected = video.data?.tracks.find((t) => t.id === selectedId);
      if (video.data?.id !== videoId || !selected) return undefined;
      const segments = await getSegments(video.data, selected);
      await addToHistory(video.data);
      return segments;
    },
    [id, track?.id],
    { execute: Boolean(track), onError },
  );

  const segments = transcript.data;
  const error = video.error ?? transcript.error;
  const url = videoUrl(id);
  const text = segments ? toText(segments) : "";

  let markdown = video.data ? `# ${escapeMarkdown(video.data.title)}\n\n` : "";
  if (error) {
    markdown += `**Could not get the transcript.** ${escapeMarkdown(error.message.replace(/\.$/, ""))}.`;
    if (error instanceof BlockedError) markdown += " Try again later.";
    else if (video.data && video.data.tracks.length > 1) markdown += " Press `Cmd+L` to choose another language.";
  } else if (segments) {
    markdown += toParagraphs(segments)
      .map((p) => {
        const link = `[${clock(p.start)}](${videoUrl(id, p.start)})`;
        return showTimestamps ? `${link} ${escapeMarkdown(p.text)}` : escapeMarkdown(p.text);
      })
      .join("\n\n");
  }

  return (
    <Detail
      isLoading={video.isLoading || transcript.isLoading}
      navigationTitle={pushed ? video.data?.title : undefined}
      markdown={markdown}
      metadata={
        video.data &&
        track && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Channel" text={video.data.channel} />
            <Detail.Metadata.Label title="Captions" text={track.name} />
            {segments && <Detail.Metadata.Label title="Words" text={text.split(/\s+/).length.toLocaleString()} />}
            {segments && (
              <Detail.Metadata.TagList title="Timestamps">
                <Detail.Metadata.TagList.Item
                  text={showTimestamps ? "On" : "Off"}
                  color={showTimestamps ? Color.Red : Color.SecondaryText}
                  onAction={() => setShowTimestamps(!showTimestamps)}
                />
              </Detail.Metadata.TagList>
            )}
            <Detail.Metadata.Link title="Video" text="Open in YouTube" target={url} />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {error && (
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              onAction={video.error ? video.revalidate : transcript.revalidate}
            />
          )}
          {segments && (
            <ActionPanel.Section>
              <Action.CopyToClipboard title="Copy Transcript" icon={Icon.Clipboard} content={text} />
              <Action.Paste
                title="Paste Transcript"
                icon={Icon.TextCursor}
                content={text}
                shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
              />
              <Action.CopyToClipboard
                title="Copy with Timestamps"
                icon={Icon.Clipboard}
                content={toTimestampedText(segments)}
                shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
              />
              <Action.CopyToClipboard
                title="Copy as SRT"
                icon={Icon.Clipboard}
                content={toSrt(segments)}
                shortcut={Keyboard.Shortcut.Common.Duplicate}
              />
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            {segments && video.data && (
              <Action.Push
                title="Search Transcript"
                icon={Icon.MagnifyingGlass}
                shortcut={{ modifiers: ["cmd"], key: "f" }}
                target={<TranscriptSearch video={video.data} segments={segments} />}
              />
            )}
            {segments && (
              <Action
                title={showTimestamps ? "Hide Timestamps" : "Show Timestamps"}
                icon={Icon.Clock}
                shortcut={{ modifiers: ["cmd"], key: "t" }}
                onAction={() => setShowTimestamps(!showTimestamps)}
              />
            )}
            {video.data && (
              <ActionPanel.Submenu
                title="Change Language"
                icon={Icon.Globe}
                shortcut={{ modifiers: ["cmd"], key: "l" }}
              >
                {video.data.tracks.map((t) => (
                  <Action
                    key={t.id}
                    title={t.name}
                    icon={t.id === track?.id ? Icon.CheckCircle : Icon.Circle}
                    onAction={() => setTrackId(t.id)}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
            <Action.OpenInBrowser
              title="Open in YouTube"
              icon={Icon.Video}
              url={url}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
            <Action.Push
              title="Show History"
              icon={Icon.List}
              shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
              target={<History />}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

/** Lists the matching lines, or the paragraphs of the transcript until something is typed. */
function TranscriptSearch({ video, segments }: { video: Video; segments: Segment[] }) {
  const [search, setSearch] = useState("");
  const paragraphs = useMemo(() => toParagraphs(segments), [segments]);
  const matches = useMemo(() => searchSegments(segments, search), [segments, search]);
  const searching = Boolean(search.trim());
  const count = matches.length.toLocaleString();

  return (
    <List
      filtering={false}
      navigationTitle={video.title}
      onSearchTextChange={setSearch}
      searchBarPlaceholder={`Search ${video.title}`}
    >
      <List.EmptyView icon={Icon.MagnifyingGlass} title="Nothing found" description="Try fewer or different words." />
      <List.Section
        title={
          !searching
            ? "Transcript"
            : matches.length > MAX_MATCHES
              ? `First ${MAX_MATCHES} of ${count} matches`
              : `${count} ${matches.length === 1 ? "match" : "matches"}`
        }
      >
        {(searching ? matches.slice(0, MAX_MATCHES) : paragraphs).map(({ start, text }, index) => {
          const url = videoUrl(video.id, start);
          return (
            <List.Item
              key={`${index}/${start}`}
              title={text}
              accessories={[{ text: clock(start) }]}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Video at This Moment" url={url} />
                  <Action.CopyToClipboard
                    title="Copy Link to This Moment"
                    content={url}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

function videoUrl(id: string, ms?: number): string {
  const url = `https://www.youtube.com/watch?v=${id}`;
  return ms === undefined ? url : `${url}&t=${Math.floor(ms / 1000)}s`;
}

function escapeMarkdown(text: string): string {
  // Raycast reads \[ \] and \( \) as math, so brackets become character codes instead.
  return text.replace(/[\\`*_{}[\]()#+\-!|<>~$&]/g, (char) =>
    "[]()".includes(char) ? `&#${char.charCodeAt(0)};` : `\\${char}`,
  );
}
