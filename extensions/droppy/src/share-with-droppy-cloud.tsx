import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { selectedFinderPaths, showNoSelectionToast } from "./add-to-shelf";
import { asDroppyError, tool } from "./lib/droppy";
import { describeError } from "./lib/feedback";
import { plural } from "./lib/format";

export type CloudShare = {
  id: string;
  name: string;
  url: string;
  size_bytes?: number;
  provider?: string;
  expires?: string | null;
};

/** `cloud_share_files`: "uploaded" with the new shares, or "started" when the upload outlasts Droppy's wait. */
export type CloudShareResult = { status: "uploaded" | "started"; shares?: CloudShare[] };

/** Droppy waits up to 2 minutes for the upload and gives the user time to answer its question first. */
const SHARE_TIMEOUT_MS = 185_000;

export async function uploadToDroppyCloud(paths: string[]): Promise<CloudShareResult> {
  return tool<CloudShareResult>("cloud_share_files", { paths }, { timeoutMs: SHARE_TIMEOUT_MS });
}

/** The share links, one per line, ready for the clipboard. */
export function shareLinks(result: CloudShareResult): string {
  return (result.shares ?? [])
    .map((share) => share.url)
    .filter(Boolean)
    .join("\n");
}

/**
 * Uploads with an animated toast while Droppy asks and uploads, copies the
 * link, and says what happened. Used by this command and by Browse Shelf.
 */
export async function shareWithDroppyCloud(paths: string[], options: { hud: boolean }) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Uploading ${plural(paths.length, "File")} to Droppy Cloud`,
    message: "Confirm in Droppy",
  });
  try {
    const result = await uploadToDroppyCloud(paths);
    const links = shareLinks(result);
    if (result.status === "started" || !links) {
      toast.style = Toast.Style.Success;
      toast.title = "Still Uploading";
      toast.message = "The link shows up in Droppy Cloud when it finishes.";
      return;
    }
    await Clipboard.copy(links);
    if (options.hud) {
      await toast.hide();
      await showHUD("Share link copied");
    } else {
      toast.style = Toast.Style.Success;
      toast.title = "Share Link Copied";
      toast.message = links.split("\n")[0];
    }
  } catch (error) {
    const description = describeError(asDroppyError(error));
    toast.style = Toast.Style.Failure;
    toast.title = description.title;
    toast.message = description.message;
    if (description.fix) toast.primaryAction = description.fix;
  }
}

export default async function Command() {
  const paths = await selectedFinderPaths();
  if (paths.length === 0) {
    await showNoSelectionToast();
    return;
  }
  await shareWithDroppyCloud(paths, { hud: true });
}
