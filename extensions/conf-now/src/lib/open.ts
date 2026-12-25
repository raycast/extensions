import { open } from "@raycast/api";
import { isGoogleMeetUrl } from "./event";
import { Prefs } from "./prefs";

// Open the conference URL. Zoom and Teams URLs are already converted to their
// native protocols when enabled; Google Meet has no protocol, so it is opened
// with the configured desktop app, falling back to the default browser.
export async function openConferenceUrl(url: string, prefs: Prefs): Promise<void> {
  if (prefs.useDirectGmeet && isGoogleMeetUrl(url)) {
    try {
      await open(url, prefs.gmeetAppName);
      return;
    } catch (error) {
      // Log only the message: the error may embed the private meeting URL
      console.error(
        `Failed to open URL with ${prefs.gmeetAppName}, falling back to default browser:`,
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }
  await open(url);
}
