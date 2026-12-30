import { DownloadSnapshot, recordedText } from "../download-session.js";
import { formatScheduled, formatSpeed } from "../format.js";
import { statusText } from "../status-text.js";
import { stillSnapshot } from "./queue-view.js";

// A background job's row, as Download History and the menu bar show it. No Raycast and no React here: the menu bar's
// model uses it and stays pure.

/** What a running job's row says: "4 of 12 · Downloading 61%", "Finishing…". */
export function runningSubtitle(snapshot: DownloadSnapshot): string {
  return statusText(snapshot);
}

/**
 * A running job's row in Download History. A download: its title, its status ("Downloading 61%") and its speed. A
 * recording leads its title with what it does (`Recording · Title`, `Waiting · Title`, `Saving · Title`), and its
 * accessory says what it has recorded (`1:23:45 · 512 MB`) or when the stream is scheduled to start.
 */
export function runningRow(
  snapshot: DownloadSnapshot,
  fallbackTitle: string,
): { title: string; subtitle?: string; accessory?: string } {
  const title = snapshot.title ?? fallbackTitle;
  const { live } = snapshot;
  // Waiting or paused: what it waits for, and no speed, which would be the last run's.
  if (snapshot.queue) return { title, subtitle: runningSubtitle(stillSnapshot(snapshot)) };
  if (!live) {
    return {
      title,
      subtitle: runningSubtitle(snapshot),
      accessory: snapshot.speed !== undefined ? formatSpeed(snapshot.speed) : undefined,
    };
  }
  switch (live.phase) {
    case "waiting":
      return {
        title: `Waiting · ${title}`,
        accessory: snapshot.meta?.startsAt ? formatScheduled(snapshot.meta.startsAt) : undefined,
      };
    case "finishing":
      return { title: `Saving · ${title}`, accessory: "Saving the recording…" };
    default:
      return snapshot.stage === "prepare"
        ? { title: `Recording · ${title}`, accessory: "Preparing…" }
        : { title: `Recording · ${title}`, accessory: recordedText(snapshot) };
  }
}
