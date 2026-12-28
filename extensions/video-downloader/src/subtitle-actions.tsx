import { Action, ActionPanel, Color, Icon, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import type { DownloadMeta } from "./lib/download-status.js";
import type { LoadedVideo } from "./lib/embedded-video.js";
import {
  languageColorIndex,
  listSubtitleTracks,
  subtitleLanguageName,
  subtitlePath,
  type SubtitleChoice,
  type SubtitleTrack,
  type SubtitleTracks,
} from "./lib/subtitles.js";
import { fetchVideoInfo } from "./subtitles.js";
import { copyToClipboardAction, describeYtdlpError, isMac } from "./utils.js";

export const DOWNLOAD_SUBTITLES_TITLE = "Download Subtitles";

// Red is left out, since it reads as an error.
const LANGUAGE_COLORS = [Color.Blue, Color.Orange, Color.Magenta, Color.Green, Color.Yellow, Color.Purple];

// A language's color, wherever the extension shows a saved subtitle file.
export function languageColor(code: string): Color {
  return LANGUAGE_COLORS[languageColorIndex(code, LANGUAGE_COLORS.length)];
}

// How a track looks in a menu or dropdown, marking one already saved. An action
// has no accessories, so the mark is its icon and title.
export function trackItemProps(track: SubtitleTrack, saved: string[]) {
  return saved.includes(track.code)
    ? { title: `${track.name} (Downloaded)`, icon: { source: Icon.CheckCircle, tintColor: languageColor(track.code) } }
    : { title: track.name, icon: Icon.Download };
}

// One section per kind of track. Raycast filters a submenu as you type, so the
// long auto-generated list stays usable.
export function SubtitleTrackItems({
  tracks,
  saved,
  onPick,
}: {
  tracks: SubtitleTracks;
  saved: string[];
  onPick: (choice: SubtitleChoice) => void;
}) {
  return (
    <>
      {tracks.written.length > 0 && (
        <ActionPanel.Section title="Subtitles">
          {tracks.written.map((track) => (
            <Action key={`written:${track.code}`} {...trackItemProps(track, saved)} onAction={() => onPick(track)} />
          ))}
        </ActionPanel.Section>
      )}
      {tracks.auto.length > 0 && (
        <ActionPanel.Section title="Auto-Generated">
          {tracks.auto.map((track) => (
            <Action key={`auto:${track.code}`} {...trackItemProps(track, saved)} onAction={() => onPick(track)} />
          ))}
        </ActionPanel.Section>
      )}
    </>
  );
}

// The .srt files already beside a video.
export function OpenSubtitlesSubmenu({ base, codes }: { base: string; codes: string[] }) {
  return (
    <ActionPanel.Submenu title="Open Subtitles" icon={Icon.Document}>
      <ActionPanel.Section title="Open">
        {codes.map((code) => (
          <Action.Open
            key={code}
            title={subtitleLanguageName(code)}
            icon={{ source: Icon.Document, tintColor: languageColor(code) }}
            target={subtitlePath(base, code)}
          />
        ))}
      </ActionPanel.Section>
      <ActionPanel.Section title={isMac ? "Show in Finder" : "Show in Explorer"}>
        {codes.map((code) => (
          <Action.ShowInFinder
            key={code}
            title={subtitleLanguageName(code)}
            icon={{ source: Icon.Finder, tintColor: languageColor(code) }}
            path={subtitlePath(base, code)}
          />
        ))}
      </ActionPanel.Section>
    </ActionPanel.Submenu>
  );
}

// For a Download History row, which keeps only the URL: the languages load
// when the submenu opens.
export function LazySubtitleSubmenu({
  url,
  batch,
  saved,
  onPick,
}: {
  url: string;
  batch?: DownloadMeta["batch"];
  saved: string[];
  onPick: (video: LoadedVideo, choice: SubtitleChoice) => void;
}) {
  const [state, setState] = useState<
    { status: "idle" | "loading" } | { status: "loaded"; video: LoadedVideo } | { status: "failed"; message: string }
  >({ status: "idle" });

  const load = () => {
    if (state.status === "loading" || state.status === "loaded") return;
    setState({ status: "loading" });
    fetchVideoInfo(url, batch).then(
      (video) => setState({ status: "loaded", video }),
      (error) => {
        const friendly = describeYtdlpError(error);
        setState({ status: "failed", message: friendly.title });
        void showToast({
          style: Toast.Style.Failure,
          title: "Could Not Load Subtitle Languages",
          message: friendly.message,
          primaryAction: copyToClipboardAction("Copy Error", error instanceof Error ? error.message : String(error)),
        });
      },
    );
  };

  const tracks = state.status === "loaded" ? listSubtitleTracks(state.video) : undefined;
  return (
    <ActionPanel.Submenu title={DOWNLOAD_SUBTITLES_TITLE} icon={Icon.Text} onOpen={load}>
      {state.status === "loaded" && tracks && (tracks.written.length > 0 || tracks.auto.length > 0) ? (
        <SubtitleTrackItems tracks={tracks} saved={saved} onPick={(choice) => onPick(state.video, choice)} />
      ) : (
        <Action
          title={
            state.status === "failed"
              ? `${state.message}. Try Again`
              : state.status === "loaded"
                ? "No Subtitles for This Video"
                : "Loading Languages…"
          }
          icon={state.status === "failed" ? Icon.ArrowClockwise : Icon.CircleProgress}
          onAction={() => {
            if (state.status === "failed") {
              setState({ status: "idle" });
              load();
            }
          }}
        />
      )}
    </ActionPanel.Submenu>
  );
}
