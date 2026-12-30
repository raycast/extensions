import fs from "node:fs";
import { Icon, List, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { downloadMeta, failureText, listProgressText, siteName, type Download } from "./lib/download-status.js";
import { formatTag, formatText, isAudioDownload, isWebUrl } from "./lib/history-labels.js";
import { probeVideo } from "./lib/variant-suffix.js";
import { subtitleLanguageName, subtitlePath } from "./lib/subtitles.js";
import { languageColor } from "./subtitle-actions.js";
import { thumbnailImage } from "./thumbnails.js";
import { getffprobePath } from "./utils.js";

// The sidebar for a Download History row.
export function DownloadDetail({
  status,
  stateLabel,
  progress,
  subtitles,
  probe,
}: {
  status: Download;
  stateLabel: string;
  progress: boolean;
  subtitles?: { base: string; codes: string[] };
  probe: boolean;
}) {
  const { title, url, playlist } = downloadMeta(status);
  // A finished video's codec and height, read from the file on disk. A row
  // that was probed before keeps its cached result while another is selected.
  const videoFile = status.state === "completed" && !isAudioDownload(status) ? status.outputPath : undefined;
  const { data: video } = useCachedPromise((file: string) => probeVideo(getffprobePath(), file), [videoFile ?? ""], {
    execute: probe && fs.existsSync(videoFile ?? ""),
  });
  const format = formatText(formatTag(status), videoFile ? video : undefined);
  const error = failureText(status);
  const image = thumbnailImage(status);
  return (
    <List.Item.Detail
      markdown={image && `![Thumbnail](${image})`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Title" text={title} />
          {url && <List.Item.Detail.Metadata.Link title="Site" text={siteName(url)} target={url} />}
          {playlist &&
            (isWebUrl(playlist.url) ? (
              <List.Item.Detail.Metadata.Link title="Playlist" text={playlist.title} target={playlist.url} />
            ) : (
              <List.Item.Detail.Metadata.Label title="Playlist" text={playlist.title} />
            ))}
          {format && <List.Item.Detail.Metadata.Label title="Format" text={format} />}
          <List.Item.Detail.Metadata.Label title="Status" text={stateLabel} />
          {progress && <List.Item.Detail.Metadata.Label title="Progress" text={listProgressText(status)} />}
          {error && <List.Item.Detail.Metadata.Label title="Error" text={error} />}
          {status.finishedAt && (
            <List.Item.Detail.Metadata.Label
              title="Finished"
              text={new Date(status.finishedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            />
          )}
          {subtitles && subtitles.codes.length > 0 && (
            <List.Item.Detail.Metadata.TagList title="Open Subtitles">
              {subtitles.codes.map((code) => (
                <List.Item.Detail.Metadata.TagList.Item
                  key={code}
                  icon={Icon.Document}
                  text={subtitleLanguageName(code)}
                  color={languageColor(code)}
                  onAction={() => open(subtitlePath(subtitles.base, code))}
                />
              ))}
            </List.Item.Detail.Metadata.TagList>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
