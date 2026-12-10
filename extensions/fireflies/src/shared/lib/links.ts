import { getApplications, open } from "@raycast/api";
import { getFirefliesConfig } from "@/shared/config/env";
import {
  buildLiveMeetingDesktopUrl,
  buildLiveMeetingWebUrl,
  buildMeetingPrepDesktopUrl,
  buildMeetingPrepWebUrl,
} from "./urls";

export {
  buildLiveMeetingDesktopUrl,
  buildLiveMeetingWebUrl,
  buildMeetingPrepDesktopUrl,
  buildMeetingPrepWebUrl,
  buildMeetingWebUrl,
  extractMeetingUrlFromText,
  isValidMeetingUrl,
} from "./urls";

const FIREFLIES_DESKTOP_BUNDLE_IDS = new Set(["ai.fireflies.desktop", "com.fireflies.desktop", "ai.fireflies.app"]);

export async function isFirefliesDesktopInstalled(): Promise<boolean> {
  try {
    const apps = await getApplications();
    return apps.some(
      (app) =>
        (app.bundleId && FIREFLIES_DESKTOP_BUNDLE_IDS.has(app.bundleId)) ||
        app.name.toLowerCase().includes("fireflies"),
    );
  } catch {
    return false;
  }
}

export async function openMeetingPrep(meetingId: string, options?: { forceWeb?: boolean }): Promise<void> {
  const config = getFirefliesConfig();
  const useDesktop = !options?.forceWeb && config.preferDesktopApp && (await isFirefliesDesktopInstalled());
  const target = useDesktop
    ? buildMeetingPrepDesktopUrl(meetingId, config.desktopScheme)
    : buildMeetingPrepWebUrl(meetingId, config.webAppUrl);
  await open(target);
}

export async function openLiveMeeting(meetingId: string, options?: { forceWeb?: boolean }): Promise<void> {
  const config = getFirefliesConfig();
  const useDesktop = !options?.forceWeb && config.preferDesktopApp && (await isFirefliesDesktopInstalled());
  const target = useDesktop
    ? buildLiveMeetingDesktopUrl(meetingId, config.desktopScheme)
    : buildLiveMeetingWebUrl(meetingId, config.webAppUrl);
  await open(target);
}
