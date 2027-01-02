import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { asFailure, DOWNLOAD_URL, explain, wayOut } from "../lib/failure";

/** Says a failure in a toast, in its own words, with the download when that is the way out. */
export async function say(error: unknown) {
  const failure = asFailure(error);
  const { title, text } = explain(failure);
  await showFailureToast(failure, {
    title,
    message: text,
    primaryAction:
      wayOut(failure) === "download" ? { title: "Download FinderGit", onAction: () => open(DOWNLOAD_URL) } : undefined,
  });
}
