import { DownloadSnapshot, recordedText } from "./download-session.js";
import { formatBitrate, formatScheduled } from "./format.js";
import { queueText } from "./jobs/queue-view.js";

// What a download's status line says, without its icon: no Raycast here, so the menu bar's model can use it and stay
// pure. download-status.ts adds the icon.

/** What a download's status says: "4 of 12 · Downloading 61%", "Finishing…", "Stopped". */
export function statusText(s: DownloadSnapshot): string {
  switch (s.status) {
    case "done":
      return s.resultTitle ?? "Downloaded";
    case "failed":
      return s.resultTitle ?? "Failed";
    case "cancelled":
      // A recording discarded, or a wait cancelled: the outcome's own word.
      return s.live ? (s.resultTitle ?? "Cancelled") : "Stopped";
    default: {
      // Waiting for a slot or paused: no worker runs it, so no percentage moves and there is no time left to tell.
      if (s.queue) return queueText(s.queue, s);
      if (s.live) return liveStatusText(s);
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
      return s.listIndex && s.listTotal && s.listTotal > 1 ? `${s.listIndex} of ${s.listTotal} · ${step}` : step;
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
function liveStatusText(s: DownloadSnapshot): string {
  switch (s.live?.phase) {
    case "waiting":
      return waitingText(s);
    case "finishing":
      return "Saving the recording…";
    default: {
      if (s.stage === "prepare") return "Preparing…";
      const bitrate = s.live?.bitrate !== undefined ? ` · ${formatBitrate(s.live.bitrate)}` : "";
      return `Recording · ${recordedText(s)}${bitrate}`;
    }
  }
}
