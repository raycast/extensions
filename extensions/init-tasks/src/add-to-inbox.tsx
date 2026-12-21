import {
  getFrontmostApplication,
  getSelectedFinderItems,
  getSelectedText,
  LaunchProps,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { request } from "./api";

/** The largest file the API takes in one upload. */
const MAX_BYTES = 100 * 1024 * 1024;

export default async function Command(props: LaunchProps<{ arguments: Arguments.AddToInbox }>) {
  const typed = (props.arguments.text || props.fallbackText || "").trim();
  if (typed) return addText(typed);

  const files = await selectedFiles();
  if (files.length > 0) return addFiles(files);

  const selected = (await getSelectedText().catch(() => "")).trim();
  if (selected) return addText(selected);

  await showToast({
    style: Toast.Style.Failure,
    title: "Nothing to add",
    message: "Type something, select text, or select files in Finder",
  });
}

/** Files selected in Finder, when Finder is the app in front. */
async function selectedFiles(): Promise<string[]> {
  try {
    const front = await getFrontmostApplication();
    if (front.bundleId !== "com.apple.finder") return [];
    const items = await getSelectedFinderItems();
    const files: string[] = [];
    for (const item of items) {
      if ((await stat(item.path)).isFile()) files.push(item.path);
    }
    return files;
  } catch {
    return [];
  }
}

async function addText(text: string) {
  const isUrl = /^https?:\/\/\S+$/i.test(text);
  try {
    await request("POST", "/inbox", { body: isUrl ? { kind: "url", url: text } : { kind: "text", text } });
    await showHUD(isUrl ? "Link added to the inbox" : "Added to the inbox");
  } catch (error) {
    await failed(error);
  }
}

async function addFiles(paths: string[]) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: paths.length === 1 ? `Uploading ${basename(paths[0])}…` : `Uploading ${paths.length} files…`,
  });
  let added = 0;
  const problems: string[] = [];
  for (const path of paths) {
    const name = basename(path);
    try {
      if ((await stat(path)).size > MAX_BYTES) throw new Error("larger than 100 MB");
      const data = await readFile(path);
      await request("POST", "/inbox/upload", {
        query: { name },
        raw: { data, contentType: "application/octet-stream" },
      });
      added += 1;
    } catch (error) {
      problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length === 0) {
    await toast.hide();
    await showHUD(added === 1 ? "File added to the inbox" : `${added} files added to the inbox`);
    return;
  }
  toast.style = Toast.Style.Failure;
  toast.title = added > 0 ? `Added ${added}, ${problems.length} failed` : "Couldn't upload";
  toast.message = problems.join("\n");
}

async function failed(error: unknown) {
  await showToast({
    style: Toast.Style.Failure,
    title: "Couldn't add to the inbox",
    message: error instanceof Error ? error.message : String(error),
  });
}
