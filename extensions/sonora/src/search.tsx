import { Action, ActionPanel, Icon, Image, LaunchProps, List, popToRoot, showToast, Toast } from "@raycast/api";
import { memo, useEffect, useMemo, useState } from "react";
import { Details, detailsOf, findAllDetails, findDetails, prepare } from "./details";
import { LoadFailed } from "./load-failed";
import {
  ask,
  clock,
  Current,
  Hit,
  openInSonora,
  performFromList,
  refreshSongs,
  search,
  send,
  showError,
} from "./sonora";
import { stopWatching, whenClosed } from "./when-closed";

const ICON = { song: Icon.Music, album: Icon.Cd, artist: Icon.Person, playlist: Icon.List };
const LABEL = { song: "Song", album: "Album", artist: "Artist", playlist: "Playlist" };

export default function Search({ fallbackText }: LaunchProps) {
  const [query, setQuery] = useState(fallbackText ?? "");
  const [kind, setKind] = useState("all");
  const { hits, error, isLoading, retry } = useSearch(query.trim());
  useEffect(() => stopWatching, []);
  const shown = useMemo(() => (kind === "all" ? hits : hits.filter((hit) => hit.kind === kind)), [hits, kind]);
  const redraw = useDetails(shown);
  const playing = usePlaying(hits);

  return (
    <List
      isLoading={isLoading}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      onSelectionChange={(id) => {
        const hit = shown.find((each) => idOf(each) === id);
        // Its turn may not come for a while. Without a picture, the icon stays.
        if (hit && !detailsOf(hit.link)) findDetails(hit.link).then(redraw, () => {});
      }}
      searchBarPlaceholder="Search songs, albums, artists and playlists"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" onChange={setKind}>
          <List.Dropdown.Item title="Everything" value="all" />
          <List.Dropdown.Item title="Songs" value="song" icon={ICON.song} />
          <List.Dropdown.Item title="Albums" value="album" icon={ICON.album} />
          <List.Dropdown.Item title="Artists" value="artist" icon={ICON.artist} />
          <List.Dropdown.Item title="Playlists" value="playlist" icon={ICON.playlist} />
        </List.Dropdown>
      }
    >
      {error ? (
        <LoadFailed error={error} onRetry={retry} />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={!query.trim() ? "Search for something to play" : isLoading ? "Searching" : "Nothing found"}
        />
      )}
      {shown.map((hit) => (
        <Result
          key={idOf(hit)}
          hit={hit}
          details={detailsOf(hit.link)}
          isPlaying={hit.kind === "song" && hit.id === playing}
        />
      ))}
    </List>
  );
}

const idOf = (hit: Hit) => `${hit.kind}-${hit.id}`;

/** Long album names would take the room of the song's own. */
const shorten = (name: string) => (name.length > 32 ? `${name.slice(0, 31).trimEnd()}…` : name);

type ResultProps = { hit: Hit; details?: Details; isPlaying: boolean };

/** Only drawn again when something about it changes, not with every key pressed or picture found for another. */
const Result = memo(function Result({ hit, details = {}, isPlaying }: ResultProps) {
  const { picture, album, year, songs, isExplicit } = details;
  const about = [year, songs && (songs === 1 ? "1 song" : `${songs} songs`)].filter(Boolean).join(" · ");
  return (
    <List.Item
      id={idOf(hit)}
      icon={picture ? { source: picture, fallback: ICON[hit.kind], mask: Image.Mask.RoundedRectangle } : ICON[hit.kind]}
      title={hit.title}
      subtitle={hit.by}
      accessories={[
        ...(album ? [{ text: shorten(album), tooltip: album }] : []),
        ...(about ? [{ text: about }] : []),
        ...(isPlaying ? [{ icon: Icon.SpeakerHigh, tooltip: "Playing now" }] : []),
        ...(isExplicit ? [{ tag: "E", tooltip: "Explicit" }] : []),
        { text: hit.duration === null ? LABEL[hit.kind] : clock(hit.duration) },
      ]}
      actions={<HitActions hit={hit} />}
    />
  );
});

function HitActions({ hit }: { hit: Hit }) {
  return (
    <ActionPanel>
      <Action
        title="Play"
        icon={Icon.Play}
        onAction={() =>
          performFromList(async () => {
            await send("play", hit.link);
            return `Playing ${hit.title}`;
          }, refreshSongs)
        }
      />
      <Action
        title="Play Next"
        icon={Icon.Forward}
        onAction={() => queue("play-next", hit, `${hit.title} plays next`)}
      />
      <Action title="Add to Queue" icon={Icon.Plus} onAction={() => queue("add", hit, `Added ${hit.title} to queue`)} />
      <Action
        title="Open in Sonora"
        icon={Icon.AppWindow}
        onAction={() =>
          performFromList(async () => {
            await openInSonora(hit.link);
            return `Opened ${hit.title}`;
          })
        }
      />
      <Action.CopyToClipboard title="Copy Link" content={hit.link} />
    </ActionPanel>
  );
}

/** How many are being queued. */
let queuing = 0;
let isClosed = false;

/** Goes back to Raycast's main search, but only after the last one is queued, since it ends this command. */
async function goBackIfDone() {
  if (isClosed && !queuing) await popToRoot();
}

/**
 * Leaves the window open, so several things can be queued in a row. Once it's closed, Raycast goes back to its main
 * search, so this one isn't still there the next time it opens.
 */
async function queue(command: "play-next" | "add", hit: Hit, done: string) {
  isClosed = false;
  queuing++;
  whenClosed(() => {
    isClosed = true;
    return goBackIfDone();
  });
  const toast = await showToast({ style: Toast.Style.Animated, title: `Queuing ${hit.title}` });
  try {
    await send(command, hit.link);
    toast.style = Toast.Style.Success;
    toast.title = done;
    await refreshSongs(["next-track"]);
  } catch (error) {
    await showError(error);
  } finally {
    queuing--;
  }
  await goBackIfDone();
}

/** How often the list is redrawn while details come in, in milliseconds. */
const REDRAW = 100;

/** Finds details from the top, for `detailsOf` to give. Returns what draws the ones found since the last time. */
function useDetails(hits: Hit[]) {
  const [, setTurn] = useState(0);
  const [redraw, stop] = useMemo(() => {
    let timer: NodeJS.Timeout | undefined;
    const draw = () => {
      timer = undefined;
      setTurn((before) => before + 1);
    };
    return [() => void (timer ??= setTimeout(draw, REDRAW)), () => clearTimeout(timer)];
  }, []);
  useEffect(() => stop, []);
  useEffect(
    () =>
      findAllDetails(
        hits.map(({ link }) => link),
        redraw,
      ),
    [hits],
  );
  return redraw;
}

/** How often to check which song is playing, in milliseconds. */
const CHECK_PLAYING = 2_000;

/** The id of the song that's playing, kept up to date while there are results. */
function usePlaying(hits: Hit[]) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!hits.length) return;
    let isStopped = false;
    let timer: NodeJS.Timeout | undefined;
    async function check() {
      const current = await ask<Current | null>("current").catch(() => undefined);
      if (isStopped) return;
      const isPlaying = current?.state === "playing" || current?.state === "loading";
      setId(isPlaying ? current.track.id : null);
      // Without an answer Sonora is closed, so the next search is soon enough.
      if (current !== undefined) timer = setTimeout(check, CHECK_PLAYING);
    }
    check();
    return () => {
      isStopped = true;
      clearTimeout(timer);
    };
  }, [hits]);
  return id;
}

function useSearch(text: string) {
  const [hits, setHits] = useState<Hit[]>([]);
  const [error, setError] = useState<unknown>();
  const [isLoading, setIsLoading] = useState(Boolean(text));
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    setIsLoading(Boolean(text));
    setError(undefined);
    if (!text) return setHits([]);
    // Typing on drops the older search, so its late answer never replaces a newer one.
    const controller = new AbortController();
    const { signal } = controller;
    // Sonora takes longer to answer than this, so it's free now but would hold up the results.
    setImmediate(prepare);
    search(text, signal)
      .then(
        (found) => {
          if (!signal.aborted) setHits(found);
        },
        (error) => {
          if (signal.aborted) return;
          setHits([]);
          setError(error);
        },
      )
      .finally(() => {
        if (!signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [text, turn]);

  return { hits, error, isLoading, retry: () => setTurn((before) => before + 1) };
}
