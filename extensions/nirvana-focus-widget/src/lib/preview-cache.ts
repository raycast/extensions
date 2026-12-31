import { Cache } from "@raycast/api";
import type { Snapshot, View } from "./model";
import { encodePreview, decodePreview } from "./preview";

function cache() {
  return new Cache({ namespace: "nirvana-previews", capacity: 8 * 1024 * 1024 });
}

export function readPreview(token: string, view: View, marker?: string) {
  try {
    const value = cache().get(view);
    return value ? decodePreview(value, token, view, marker) : undefined;
  } catch {
    return undefined;
  }
}

export function savePreview(snapshot: Snapshot, token: string, view: View, marker?: string) {
  try {
    cache().set(view, encodePreview(snapshot, token, view, marker));
  } catch {
    // Disk cache failures must not interrupt a successful fetch.
  }
}

export function clearPreviews() {
  try {
    cache().clear();
  } catch {
    // Revision and credential checks also isolate old data.
  }
}
