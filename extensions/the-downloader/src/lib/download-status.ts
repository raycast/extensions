import { Color, Icon } from "@raycast/api";
import { DownloadSnapshot, recordedText } from "./download-session.js";
import { formatBitrate, formatScheduled } from "./format.js";

/** What a download's status says, and its icon: "4 of 12 · Downloading 61%", "Finishing…", "Stopped". */
export function statusLine(s: DownloadSnapshot): { text: string; icon: { source: Icon; tintColor: Color } } {
  switch (s.status) {
    case "done":
      return { text: s.resultTitle ?? "Downloaded", icon: { source: Icon.CheckCircle, tintColor: Color.Green } };
    case "failed":
      return { text: s.resultTitle ?? "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } };
    case "cancelled":
      // A recording discarded, or a wait cancelled: the outcome's own word.
      if (s.live)
        return { text: s.resultTitle ?? "Cancelled", icon: { source: Icon.Stop, tintColor: Color.SecondaryText } };
      return { text: "Stopped", icon: { source: Icon.Stop, tintColor: Color.SecondaryText } };
    default: {
      if (s.live) return liveStatusLine(s);
      const percent = s.percent !== undefined && s.stage !== "process" ? ` ${Math.floor(s.percent)}%` : "";
      const step =
        s.stage === "prepare"
          ? "Preparing…"
          : s.stage === "process"
            ? "Finishing…"
            : s.items > 0
              ? `Downloading · ${s.items}`
              : s.cutting && !percent
                ? "Cutting the clip…"
                : `Downloading${percent}`;
      // A playlist leads with the video it is on.
      const text = s.listIndex && s.listTotal && s.listTotal > 1 ? `${s.listIndex} of ${s.listTotal} · ${step}` : step;
      return { text, icon: { source: Icon.CircleProgress, tintColor: Color.Blue } };
    }
  }
}

/** A wait's line: "Waiting for the stream to start", and when it is scheduled to when the site said. */
export function waitingText(s: DownloadSnapshot, now: number = Date.now()): string {
  const at = s.meta?.startsAt;
  return at ? `Waiting for the stream to start · ${formatScheduled(at, now)}` : "Waiting for the stream to start";
}

/**
 * A running recording's status. No percentage and no time left: a recording has no end. Its recorded time (of the
 * stream's own clock), its size and its bitrate instead.
 */
function liveStatusLine(s: DownloadSnapshot): { text: string; icon: { source: Icon; tintColor: Color } } {
  switch (s.live?.phase) {
    case "waiting":
      return { text: waitingText(s), icon: { source: Icon.Clock, tintColor: Color.Orange } };
    case "finishing":
      return { text: "Saving the recording…", icon: { source: Icon.CircleProgress, tintColor: Color.Blue } };
    default: {
      if (s.stage === "prepare")
        return { text: "Preparing…", icon: { source: Icon.CircleProgress, tintColor: Color.Blue } };
      const bitrate = s.live?.bitrate !== undefined ? ` · ${formatBitrate(s.live.bitrate)}` : "";
      return {
        text: `Recording · ${recordedText(s)}${bitrate}`,
        icon: { source: Icon.CircleFilled, tintColor: Color.Red },
      };
    }
  }
}
