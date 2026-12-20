import { Icon, List, open } from "@raycast/api";
import { downloadMeta, listProgressText, siteName, type Download } from "./lib/download-status.js";
import { subtitleLanguageName, subtitlePath } from "./lib/subtitles.js";
import { languageColor } from "./subtitle-actions.js";
import { thumbnailImage } from "./thumbnails.js";

// The sidebar for a Download History row.
export function DownloadDetail({
  status,
  stateLabel,
  progress,
  subtitles,
}: {
  status: Download;
  stateLabel: string;
  progress: boolean;
  subtitles?: { base: string; codes: string[] };
}) {
  const { title, url } = downloadMeta(status);
  const image = thumbnailImage(status);
  return (
    <List.Item.Detail
      markdown={image && `![Thumbnail](${image})`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Title" text={title} />
          {url && <List.Item.Detail.Metadata.Link title="Site" text={siteName(url)} target={url} />}
          <List.Item.Detail.Metadata.Label title="Status" text={stateLabel} />
          {progress && <List.Item.Detail.Metadata.Label title="Progress" text={listProgressText(status)} />}
          {status.error && <List.Item.Detail.Metadata.Label title="Error" text={status.error.message} />}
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
