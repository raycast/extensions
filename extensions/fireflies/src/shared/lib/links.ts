import { getApplications, open } from "@raycast/api";
import { getFirefliesConfig } from "@/shared/config/env";
import {
  buildLiveMeetingDesktopUrl,
  buildLiveMeetingWebUrl,
  buildMeetingPrepDesktopUrl,
  buildMeetingPrepWebUrl as buildMeetingPrepWebUrlWithBase,
  buildMeetingWebUrl as buildMeetingWebUrlWithBase,
} from "./urls";

export {
  buildLiveMeetingDesktopUrl,
  buildLiveMeetingWebUrl,
  buildMeetingPrepDesktopUrl,
  extractMeetingUrlFromText,
  isValidMeetingUrl,
} from "./urls";

export function buildMeetingWebUrl(meetingId: string, webAppUrl = getFirefliesConfig().webAppUrl): string {
  return buildMeetingWebUrlWithBase(meetingId, webAppUrl);
}

export function buildMeetingPrepWebUrl(meetingId: string, webAppUrl = getFirefliesConfig().webAppUrl): string {
  return buildMeetingPrepWebUrlWithBase(meetingId, webAppUrl);
}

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
    : buildMeetingPrepWebUrlWithBase(meetingId, config.webAppUrl);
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
