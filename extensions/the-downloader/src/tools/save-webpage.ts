import fs from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { Tool, getPreferenceValues } from "@raycast/api";
import { WebpageMode, aiLink, aiWebpageMode, assertSource } from "../lib/ai-save.js";
import { saveModeLabel } from "../lib/filetype.js";
import { recordDownload } from "../lib/history.js";
import { requireDestination } from "../lib/destination.js";
import { reserveWebpagePath, runMonolithSave } from "../lib/monolith.js";
import { archiveNote, savePageAsMarkdown } from "../lib/page-markdown.js";
import { assertPublicHost } from "../lib/safe-fetch.js";
import { downloadPath, getIdleTimeoutMs, getMonolithPath, markdownPath } from "../utils.js";

type Input = {
  /**
   * The web page to save: an article, a documentation page, any page that isn't a video or a social post.
   */
  url: string;
  /**
   * How to save it. "markdown" for the article as a Markdown note: its text, links and images.
   * "html" for the whole page as one self-contained .html file that opens offline.
   * Leave it out unless the user asked for one of them: their own default is used then.
   */
  format?: "markdown" | "html";
};

function modeOf(input: Input): WebpageMode {
  return aiWebpageMode(input.format, getPreferenceValues<ExtensionPreferences>().webpageSaveMode);
}

/** A save writes a file the user didn't pick in a form: ask first, and say what and where. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const mode = modeOf(input);
  return {
    message: mode === "markdown" ? "Save this page as a Markdown note?" : "Save this page as an HTML file?",
    info: [
      { name: "Link", value: String(input.url ?? "") },
      { name: "Format", value: saveModeLabel(mode) },
      { name: "Folder", value: mode === "markdown" ? markdownPath : downloadPath },
    ],
  };
};

/**
 * Save a web page to the user's computer: as a Markdown note (the article's
 * text, links and images, with its title, source and date on top) or as one
 * self-contained .html file. Use it when the user asks to save, keep, archive
 * or download a page or article — to read or summarize one, use read-link,
 * which saves nothing. Returns the saved file's path. Refuses local and
 * private network addresses.
 */
export default async function tool(input: Input) {
  const url = aiLink(input.url);
  assertSource(url, "webpage");
  // A prompt-injected link could point at the router or a service on this
  // computer and save the answer into the download folder.
  await assertPublicHost(url, { action: "save" });

  const prefs = getPreferenceValues<ExtensionPreferences>();
  const mode = modeOf(input);
  const startedAt = Date.now();
  let filePath: string;
  let title: string | undefined;
  let note = "";
  const folder = mode === "markdown" ? markdownPath : downloadPath;
  await requireDestination(folder, undefined, mode === "markdown");
  if (mode === "markdown") {
    const saved = await savePageAsMarkdown(url, folder, { localImages: !!prefs.markdownImages });
    ({ filePath, title } = saved);
    // A page the site wouldn't show was read from the Internet Archive: say so.
    note = archiveNote(saved.archive);
  } else {
    const monolithPath = getMonolithPath();
    if (!fs.existsSync(monolithPath)) {
      throw new Error(
        "monolith is not installed, so the page can't be saved as HTML. Open The Downloader's Download command to install it, or save the page as Markdown.",
      );
    }
    ({ filePath } = await runMonolithSave(monolithPath, {
      url,
      outputPath: reserveWebpagePath(folder, url),
      noJavaScript: mode === "lightweight",
      idleMs: getIdleTimeoutMs(),
    }));
  }

  // Show AI saves in the Download History too.
  await recordDownload({
    id: randomUUID(),
    url,
    kind: "website",
    status: "done",
    title,
    format: saveModeLabel(mode),
    folder,
    filePath,
    startedAt,
    finishedAt: Date.now(),
  });

  return {
    savedPath: filePath,
    fileName: path.basename(filePath),
    title,
    format: saveModeLabel(mode),
    ...(note ? { note } : {}),
  };
}
