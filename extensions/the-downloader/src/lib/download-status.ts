import { Color, Icon } from "@raycast/api";
import { DownloadSnapshot } from "./download-session.js";
import { statusText, waitingText } from "./status-text.js";

export { statusText, waitingText };

type StatusIcon = { source: Icon; tintColor: Color };

/** What a download's status says, and its icon: "4 of 12 · Downloading 61%", "Finishing…", "Stopped". */
export function statusLine(s: DownloadSnapshot): { text: string; icon: StatusIcon } {
  return { text: statusText(s), icon: statusIcon(s) };
}

function statusIcon(s: DownloadSnapshot): StatusIcon {
  switch (s.status) {
    case "done":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "failed":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    case "cancelled":
      return { source: Icon.Stop, tintColor: Color.SecondaryText };
    default: {
      if (s.queue) {
        return s.queue.state === "queued"
          ? { source: Icon.Clock, tintColor: Color.SecondaryText }
          : { source: Icon.Pause, tintColor: s.queue.reason === "blocked" ? Color.Orange : Color.SecondaryText };
      }
      if (s.live) return liveStatusIcon(s);
      return { source: Icon.CircleProgress, tintColor: Color.Blue };
    }
  }
}

/** A recording's icon: a red dot while it records, a clock while it waits for its stream. */
function liveStatusIcon(s: DownloadSnapshot): StatusIcon {
  switch (s.live?.phase) {
    case "waiting":
      return { source: Icon.Clock, tintColor: Color.Orange };
    case "finishing":
      return { source: Icon.CircleProgress, tintColor: Color.Blue };
    default:
      return s.stage === "prepare"
        ? { source: Icon.CircleProgress, tintColor: Color.Blue }
        : { source: Icon.CircleFilled, tintColor: Color.Red };
  }
}
