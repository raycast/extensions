import { basename } from "node:path";
import type { Forecast, Problem } from "./forecast.ts";
import { formatBytes, formatDuration } from "./format.ts";
import { type Target, targetTitle } from "./targets.ts";
import type { Selection } from "./videos.ts";

interface Explanation {
  title: string;
  message: string;
}

/** Why there is nothing to convert, or undefined when there is. */
export function explainEmpty({ videos, others }: Selection): Explanation | undefined {
  if (videos.length > 0) return undefined;
  if (others.length === 0) {
    return { title: "No video selected", message: "Select a video in Finder, or copy one, and try again." };
  }
  return {
    title: others.length === 1 ? `${basename(others[0])} isn't a video` : "None of the selected files are videos",
    message: "Select a video in Finder and try again.",
  };
}

/** The confirmation shown after handing videos to the app. */
export function describeHandOff({ videos, others, fromClipboard }: Selection, target: Target): string {
  const what = fromClipboard ? "copied video" : videos.length === 1 ? "video" : `${videos.length} videos`;
  const goal = typeof target === "number" ? `to get under ${target} MB` : `for ${targetTitle(target)}`;
  const skipped =
    others.length === 0
      ? ""
      : `, skipped ${others.length} that ${others.length === 1 ? "isn't a video" : "aren't videos"}`;
  return `Sent ${what} to TinyClip ${goal}${skipped}`;
}

/** A heading for the list: the name, or how many, then total size and length once known. */
export function describeVideos({ videos, fromClipboard }: Selection, forecast?: Forecast) {
  const title = videos.length === 1 ? basename(videos[0]) : `${videos.length} videos`;
  if (!forecast) return { title };
  const bytes = forecast.videos.reduce((total, video) => total + video.bytes, 0);
  const duration = forecast.videos.reduce((total, video) => total + video.duration, 0);
  const details = [formatBytes(bytes), formatDuration(duration)];
  if (fromClipboard) details.push("from the clipboard");
  return { title, subtitle: details.join(", ") };
}

/** Why none of the videos can be converted. */
export function explainUnreadable(problems: Problem[]): Explanation {
  if (problems.length === 1) return { title: `Can't read ${basename(problems[0].path)}`, message: problems[0].message };
  return {
    title: `Can't read these ${problems.length} videos`,
    message: problems.map(({ path, message }) => `${basename(path)}: ${message}`).join("\n"),
  };
}
