import { runAppleScript } from "@raycast/utils";
import { execFile } from "child_process";
import { promisify } from "util";
import { Image, environment } from "@raycast/api";

const execFileAsync = promisify(execFile);

type NotificationOptions = {
  title: string;
  message: string;
  icon?: Image.ImageLike;
  url?: string;
};

const PATH = [
  ".",
  "/bin",
  "/usr/bin",
  "/usr/gnu/bin",
  "/usr/local/bin",
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
].join(":");

function isImage(obj: unknown): obj is Image {
  return typeof obj === "object" && obj !== null && "source" in obj;
}
function extractUrlFromImageLike(favicon?: Image.ImageLike) {
  if (typeof favicon === "string") return favicon;
  if (favicon instanceof URL) return favicon.toString();
  if (isImage(favicon)) {
    const src = favicon.source;
    if (typeof src === "string") return src;
    if (src instanceof URL) return src.toString();
    if (typeof src === "object" && src !== null && "light" in src && src.light) {
      // Return light or dark depending on user env
      return environment.appearance === "dark" ? src.dark : src.light;
    }
  }
  return undefined;
}

export async function showNotification({ title, message, icon, url }: NotificationOptions) {
  try {
    const image = extractUrlFromImageLike(icon);
    const args = ["-title", title, "-message", message];
    if (image) args.push("-contentImage", image);
    if (url) args.push("-open", url);

    await execFileAsync("terminal-notifier", args, { env: { ...process.env, PATH } });
  } catch {
    // Written into the script, a story title could close the string and run as code.
    await runAppleScript(
      `on run argv
        display notification (item 1 of argv) with title (item 2 of argv)
      end run`,
      [message, title],
    );
  }
}
