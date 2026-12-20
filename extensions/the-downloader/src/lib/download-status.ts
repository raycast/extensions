import { Color, Icon } from "@raycast/api";
import type { DownloadSnapshot } from "./download-session.js";

/** What a download's status says, and its icon: "4 of 12 · Downloading 61%", "Finishing…", "Stopped". */
export function statusLine(s: DownloadSnapshot): { text: string; icon: { source: Icon; tintColor: Color } } {
  switch (s.status) {
    case "done":
      return { text: s.resultTitle ?? "Downloaded", icon: { source: Icon.CheckCircle, tintColor: Color.Green } };
    case "failed":
      return { text: s.resultTitle ?? "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } };
    case "cancelled":
      return { text: "Stopped", icon: { source: Icon.Stop, tintColor: Color.SecondaryText } };
    default: {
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
