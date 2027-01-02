import type { Target } from "./targets.ts";

export function convertURL(videos: string[], target: Target): string {
  const limit = typeof target === "number" ? `max=${target}` : `for=${encodeURIComponent(target.id)}`;
  return `tinyclip://convert?${fileQuery(videos)}&${limit}`;
}

export function openURL(videos: string[]): string {
  return `tinyclip://open?${fileQuery(videos)}`;
}

// Not URLSearchParams: it writes a space as "+", which the app would read as a plus sign.
function fileQuery(videos: string[]): string {
  return videos.map((path) => `file=${encodeURIComponent(path)}`).join("&");
}
