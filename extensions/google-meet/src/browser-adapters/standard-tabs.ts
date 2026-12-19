import { runCandidateScript } from "../utils/apple-script";
import { normalizeMeetingUrl } from "../utils/meeting-url";
import { getStandardTabsScript } from "../utils/scripts";
import type { MeetingUrlSource } from "./types";

/**
 * Reads Safari, whose AppleScript dictionary supports enumerating
 * `tabs of window` for every window, not just the active tab of the front
 * window.
 *
 * Every tab is read, so a meeting tab already open would be taken for the new
 * one: the links open before the creation URL is opened are recorded and left
 * out of the candidates.
 */
export function createStandardTabsAdapter(appName: string, bundleId?: string): MeetingUrlSource {
  const script = getStandardTabsScript(appName, bundleId);
  const existingMeetingUrls = new Set<string>();
  const key = (url: string) => normalizeMeetingUrl(url) ?? url;

  return {
    usesClipboardFallback: false,
    async recordExistingMeetings() {
      for (const url of await runCandidateScript(script)) {
        existingMeetingUrls.add(key(url));
      }
    },
    async getCandidateUrls() {
      const urls = await runCandidateScript(script);
      return urls.filter((url) => !existingMeetingUrls.has(key(url)));
    },
  };
}
