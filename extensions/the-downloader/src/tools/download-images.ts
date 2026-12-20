import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { Tool, getPreferenceValues } from "@raycast/api";
import { aiLink, assertSource } from "../lib/ai-save.js";
import { resolveBrowser } from "../lib/browsers.js";
import { GalleryDownloadError, isLoginRequiredError, runGalleryDownload } from "../lib/gallerydl.js";
import { recordDownload } from "../lib/history.js";
import { galleryLimits } from "../lib/limits.js";
import { errorSummary } from "../lib/run.js";
import { assertPublicHost } from "../lib/safe-fetch.js";
import { downloadPath, getGalleryDlPath, getIdleTimeoutMs } from "../utils.js";
import { requireDestination } from "../lib/destination.js";
import { settleOnStart } from "../lib/jobs/env.js";

type Input = {
  /**
   * The post or gallery whose images to download: Instagram, Reddit, Imgur, Pinterest, Flickr, Tumblr, Pixiv, DeviantArt…
   */
  url: string;
};

/** The browser whose login gallery-dl uses, as the Download command does (Cookies from Browser). */
function browser() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return resolveBrowser(prefs.cookiesFromBrowser ?? "", prefs.cookiesFromBrowserCustom);
}

/** A download writes files the user didn't pick in a form: ask first, and say what, where and with which login. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { maxFiles } = galleryLimits();
  const { label } = browser();
  return {
    message: "Download this link's images?",
    info: [
      { name: "Link", value: String(input.url ?? "") },
      { name: "Folder", value: downloadPath },
      { name: "Files", value: maxFiles ? `Up to ${maxFiles}` : "All of them" },
      ...(label ? [{ name: "Login", value: `Your ${label} session` }] : []),
    ],
  };
};

/**
 * Download the images of a social post or an image gallery to the user's
 * computer with gallery-dl, as the Download command does: with the same
 * per-run limit, pauses and browser login. Use it when the user asks to
 * download or save a post's pictures — to read a post, use read-link, which
 * saves nothing. Returns the folder and how many files were saved. Refuses
 * local and private network addresses.
 */
export default async function tool(input: Input) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up this tool.
  void settleOnStart();
  const url = aiLink(input.url);
  assertSource(url, "gallery");
  await assertPublicHost(url, { action: "download" });

  const galleryDlPath = getGalleryDlPath();
  if (!fs.existsSync(galleryDlPath)) {
    throw new Error("gallery-dl is not installed. Open The Downloader's Download command to install it.");
  }
  const login = browser();
  if (login.warning) throw new Error(`Cookies from Browser: ${login.warning}`);

  await requireDestination(downloadPath);
  const startedAt = Date.now();
  let files: number;
  let note: string | undefined;
  try {
    ({ files } = await runGalleryDownload(
      galleryDlPath,
      {
        url,
        destination: downloadPath,
        cookiesFromBrowser: login.spec || undefined,
        ...galleryLimits(),
        idleMs: getIdleTimeoutMs(),
      },
      () => undefined,
    ));
  } catch (error) {
    if (isLoginRequiredError(error)) {
      throw new Error(
        login.label
          ? `This link needs a login. Sign in to the site in ${login.label}, or choose another browser under Cookies from Browser in the extension's preferences.`
          : "This link needs a login. Choose the browser you're signed in with under Cookies from Browser in the extension's preferences.",
      );
    }
    const reason = errorSummary(error instanceof Error ? error.message : String(error), 300);
    // gallery-dl fails the whole run when only some items do: what was saved is still there.
    if (!(error instanceof GalleryDownloadError) || error.files === 0) {
      throw new Error(`Failed to download the images: ${reason}`);
    }
    files = error.files;
    note = `Some files failed: ${reason}`;
  }
  if (files === 0) {
    throw new Error("No new files were downloaded: they may be saved already, or the link needs a login.");
  }

  // Show AI downloads in the Download History too.
  await recordDownload({
    id: randomUUID(),
    url,
    kind: "gallery",
    status: "done",
    items: files,
    folder: downloadPath,
    startedAt,
    finishedAt: Date.now(),
  });

  return { folder: downloadPath, files, ...(note ? { note } : {}) };
}
