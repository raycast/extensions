import { Clipboard, getSelectedFinderItems, getSelectedText } from "@raycast/api";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname } from "node:path";

const MARKDOWN_EXTENSIONS = new Set([".md", ".markdown", ".mdown", ".mkd", ".mdx", ".txt"]);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function requireText(text: string | undefined, message: string): string {
  if (!text?.trim()) throw new Error(message);
  return text;
}

export async function selectedText(): Promise<string> {
  try {
    return requireText(await getSelectedText(), "No text is selected in the frontmost app.");
  } catch {
    throw new Error("No text is selected in the frontmost app. Select some Markdown and run the command again.");
  }
}

export async function clipboardText(): Promise<string> {
  return requireText(await Clipboard.readText(), "The clipboard has no text. Copy some Markdown first.");
}

/** The selection when there is one, otherwise the clipboard. */
export async function selectedOrClipboardText(): Promise<string> {
  try {
    return await selectedText();
  } catch {
    return requireText(
      await Clipboard.readText(),
      "Select some text or copy it to the clipboard, then run the command again.",
    );
  }
}

export type MarkdownFile = {
  markdown: string;
  /** Folder of the file, which its relative links and images point into. */
  folder: string;
};

export async function finderMarkdownFile(): Promise<MarkdownFile> {
  let paths: string[];
  try {
    paths = (await getSelectedFinderItems()).map((item) => item.path);
  } catch {
    throw new Error("Select a Markdown file in Finder, then run the command again.");
  }
  const path = paths.find((candidate) => MARKDOWN_EXTENSIONS.has(extname(candidate).toLowerCase()));
  if (!path) throw new Error("The Finder selection has no Markdown file (.md, .markdown, .mdx or .txt).");
  if ((await stat(path)).size > MAX_FILE_BYTES) throw new Error("This file is larger than 5 MB.");
  const markdown = requireText(await readFile(path, "utf8"), "This file is empty.");
  return { markdown, folder: dirname(path) };
}
