import { randomUUID } from "node:crypto";
import path from "node:path";
import { Tool, getPreferenceValues } from "@raycast/api";
import { aiLink, assertSource } from "../lib/ai-save.js";
import { saveModeLabel } from "../lib/filetype.js";
import { recordDownload } from "../lib/history.js";
import { requireDestination } from "../lib/destination.js";
import { archiveNote, savePageAsMarkdown } from "../lib/page-markdown.js";
import { assertPublicHost } from "../lib/safe-fetch.js";
import { markdownPath } from "../utils.js";
import { settleOnStart } from "../lib/jobs/env.js";

type Input = {
  /**
   * The web page to save: an article, a documentation page, any page that isn't a video or a social post.
   */
  url: string;
};

function requireMarkdown(input: Input) {
  if ("format" in input && input.format !== undefined && input.format !== "markdown") {
    throw new Error("AI saves pages as Markdown only. For HTML, open Download and choose Complete or Lightweight.");
  }
}

/** A save writes a file the user didn't pick in a form: ask first, and say what and where. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  requireMarkdown(input);
  return {
    message: "Save this page as a Markdown note?",
    info: [
      { name: "Link", value: String(input.url ?? "") },
      { name: "Format", value: saveModeLabel("markdown") },
      { name: "Folder", value: markdownPath },
    ],
  };
};

/**
 * Save a web page as a Markdown note only. For HTML, use the manual Download command.
 * Use this tool when the user asks to save, keep, archive
 * or download a page or article — to read or summarize one, use read-link,
 * which saves nothing. Returns the saved file's path. Refuses local and
 * private network addresses.
 */
export default async function tool(input: Input) {
  // Downloads that finished while no command was open: recorded and counted now, without holding up this tool.
  void settleOnStart();
  requireMarkdown(input);
  const url = aiLink(input.url);
  assertSource(url, "webpage");
  // A prompt-injected link could point at the router or a service on this
  // computer and save the answer into the download folder.
  await assertPublicHost(url, { action: "save" });

  const prefs = getPreferenceValues<ExtensionPreferences>();
  const startedAt = Date.now();
  const folder = markdownPath;
  await requireDestination(folder, undefined, true);
  const { filePath, title, archive } = await savePageAsMarkdown(url, folder, { localImages: !!prefs.markdownImages });
  const note = archiveNote(archive);

  // Show AI saves in the Download History too.
  await recordDownload({
    id: randomUUID(),
    url,
    kind: "website",
    status: "done",
    title,
    format: saveModeLabel("markdown"),
    folder,
    filePath,
    startedAt,
    finishedAt: Date.now(),
  });

  return {
    savedPath: filePath,
    fileName: path.basename(filePath),
    title,
    format: saveModeLabel("markdown"),
    ...(note ? { note } : {}),
  };
}
