import { type DownloadSnapshot, recordedText } from "../download-session.js";
import { formatBytes, formatScheduled, progressMessage } from "../format.js";

// What a running job's toast says, from the snapshots its worker writes. The runners that once fed the toast directly
// now run in the worker, so this is all the toast can learn from. No Raycast here: Fast Download and tests use it too.

/** What a running job's toast says: its title when the job has moved on to another phase, and its message. */
export function jobToast(s: DownloadSnapshot): { title?: string; message?: string } {
  if (s.live) return liveToast(s);
  if (s.kind === "gallery") return { message: `${s.items} files` };
  // A direct file: how far it is, or how much has arrived when the server named no size.
  if (s.kind === "file" && s.downloadedBytes !== undefined) {
    const message =
      s.percent !== undefined
        ? progressMessage(s)
        : [formatBytes(s.downloadedBytes), progressMessage(s)].filter(Boolean).join(" · ");
    return { message };
  }
  // A saved page goes on to the files it links to, a phase with its own name.
  if (s.detail?.startsWith("Linked file ")) return { title: "Downloading Linked Files", message: s.detail };
  return {};
}

/** A recording's toast: what it does, and what it has recorded or when the stream is scheduled. */
function liveToast(s: DownloadSnapshot): { title?: string; message?: string } {
  switch (s.live?.phase) {
    case "waiting":
      return s.meta?.startsAt
        ? { title: "Waiting for the stream to start", message: `Scheduled for ${formatScheduled(s.meta.startsAt)}` }
        : { title: "Waiting for the stream to start" };
    case "finishing":
      return { title: "Saving the recording…" };
    default: {
      // Before the tool says anything the toast keeps the words it was started with.
      if (s.stage === "prepare") return {};
      return { title: "Recording…", message: recordedText(s) };
    }
  }
}
