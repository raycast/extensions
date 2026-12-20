import type { DownloadSnapshot } from "../download-session.js";

// What a running job's toast says, from the snapshots its worker writes. The runners that once fed the toast directly
// now run in the worker, so this is all the toast can learn from. No Raycast here: Fast Download and tests use it too.

/** What a running job's toast says: its title when the job has moved on to another phase, and its message. */
export function jobToast(s: DownloadSnapshot): { title?: string; message?: string } {
  if (s.kind === "gallery") return { message: `${s.items} files` };
  // A saved page goes on to the files it links to, a phase with its own name.
  if (s.detail?.startsWith("Linked file ")) return { title: "Downloading Linked Files", message: s.detail };
  return {};
}
