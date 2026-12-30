import { Color, Icon, Image, Widget } from "@raycast/api";
import { downloadMeta } from "../lib/download-status.js";
import { openTitle } from "../lib/history-labels.js";
import { statusGauges, type Outcome, type StatusGauge } from "../lib/widget-labels.js";
import { CardActions, DownloadActions, EmptyCard, finishedFile, MARK_ICONS, useDownloadRows } from "../widget-data.js";

const OUTCOME_ICONS: Record<Outcome, Image.ImageLike> = {
  done: { source: Icon.Check, tintColor: Color.Green },
  failed: MARK_ICONS.failed,
  canceled: { source: Icon.Minus, tintColor: Color.SecondaryText },
};
const OUTCOME_COLORS: Record<Outcome, Color> = {
  done: Color.Green,
  failed: Color.Red,
  canceled: Color.SecondaryText,
};

function toGauge(gauge: StatusGauge) {
  if (gauge.kind === "batch") {
    const { id, batchId, mark, value, subtitle, fraction, tooltip } = gauge;
    const color = mark ? OUTCOME_COLORS[mark] : Color.Blue;
    return { id, batchId, mark, value, subtitle, fraction, tooltip, title: subtitle, color };
  }
  const { title, url, batch } = downloadMeta(gauge.status);
  const batchId = batch?.id;
  if (gauge.kind === "running") return { id: gauge.id, title, url, batchId, ...gauge.reading, color: Color.Blue };
  const file = finishedFile(gauge.status);
  const { id, mark, value, subtitle, tooltip } = gauge;
  const open = openTitle(gauge.status);
  return {
    id,
    title,
    url,
    batchId,
    file,
    open,
    mark,
    value,
    subtitle,
    tooltip,
    fraction: 1,
    color: OUTCOME_COLORS[mark],
  };
}

// There is no Cancel Download here: a click on a widget acts at once, and
// canceling deletes the partial file.
export default function DownloadsInProgress() {
  const { rows, isUnreadable } = useDownloadRows((downloads) => statusGauges(downloads, Date.now()).map(toGauge));
  return (
    <Widget.Gauges isLoading={false} actions={<CardActions rows={rows} isUnreadable={isUnreadable} />}>
      <EmptyCard title="Nothing downloading" isUnreadable={isUnreadable} />
      {rows.map(({ url, file, open, mark, batchId, ...gauge }) => (
        <Widget.Gauges.Item
          key={gauge.id}
          {...gauge}
          icon={mark && OUTCOME_ICONS[mark]}
          actions={<DownloadActions file={file} openTitle={open} url={url} batchId={batchId} />}
        />
      ))}
    </Widget.Gauges>
  );
}
