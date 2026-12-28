import { Icon, Image, Widget } from "@raycast/api";
import { downloadMeta, type Download } from "../lib/download-status.js";
import { openTitle } from "../lib/history-labels.js";
import { recentDownloads, recentText } from "../lib/widget-labels.js";
import { thumbnailSource } from "../thumbnails.js";
import { CardActions, DownloadActions, EmptyCard, finishedFile, MARK_ICONS, useDownloadRows } from "../widget-data.js";

function toRow(status: Download) {
  const { title, url, batch } = downloadMeta(status);
  const file = finishedFile(status);
  return {
    id: status.id,
    title,
    url,
    batchId: batch?.id,
    file,
    openTitle: openTitle(status),
    artwork: thumbnailSource(status),
    ...recentText(status, !!file, Date.now()),
  };
}

type Row = ReturnType<typeof toRow>;

function rowIcon({ artwork, file }: Row): Image.ImageLike {
  if (artwork) return { source: artwork, fallback: Icon.Video, mask: Image.Mask.RoundedRectangle };
  return file ? { fileIcon: file } : Icon.Video;
}

export default function RecentDownloads() {
  const { rows, isUnreadable } = useDownloadRows((downloads) => recentDownloads(downloads).map(toRow));
  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Rows}
      actions={<CardActions rows={rows} isUnreadable={isUnreadable} latestFile={rows.find((row) => row.file)?.file} />}
    >
      <EmptyCard title="No downloads yet" isUnreadable={isUnreadable} />
      {rows.map((row) => (
        <Widget.List.Item
          key={row.id}
          id={row.id}
          title={row.title}
          icon={rowIcon(row)}
          accessories={[{ text: row.text, icon: row.mark && MARK_ICONS[row.mark], tooltip: row.tooltip }]}
          actions={<DownloadActions file={row.file} openTitle={row.openTitle} url={row.url} batchId={row.batchId} />}
        />
      ))}
    </Widget.List>
  );
}
