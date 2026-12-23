import { getApplications, open, showHUD, showToast, Toast } from "@raycast/api";
import { buildLensUrl, normalizeHttpUrl } from "./url";

const LENS_BUNDLE_ID = "com.angelakismax.browser";
const LENS_MISSING_MESSAGE = "Install Lens from the Mac App Store to send links to your phone.";
const MAX_HUD_LABEL_LENGTH = 48;

async function findLensApp() {
  const apps = await getApplications();
  return apps.find((app) => app.bundleId === LENS_BUNDLE_ID || app.name === "Lens");
}

async function showLensMissingToast(): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: "Lens for Mac not found",
    message: LENS_MISSING_MESSAGE,
  });
}

export async function openLens(): Promise<void> {
  const lensApp = await findLensApp();
  if (!lensApp) {
    await showLensMissingToast();
    return;
  }
  await open(lensApp.path);
}

/**
 * Ensures Lens for Mac is installed and opens the sendtolens:// URL.
 */
export async function sendToLens(
  targetUrl: string,
  title?: string,
  { showHud = true }: { showHud?: boolean } = {},
): Promise<boolean> {
  const normalizedUrl = normalizeHttpUrl(targetUrl);
  if (!normalizedUrl) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Invalid URL",
      message: "Expected an http:// or https:// link.",
    });
    return false;
  }

  const lensApp = await findLensApp();
  if (!lensApp) {
    await showLensMissingToast();
    return false;
  }

  const lensUrl = buildLensUrl(normalizedUrl, title);
  await open(lensUrl);

  const rawLabel = title?.trim() || new URL(normalizedUrl).hostname;
  const label =
    rawLabel.length > MAX_HUD_LABEL_LENGTH ? `${rawLabel.slice(0, MAX_HUD_LABEL_LENGTH - 1).trimEnd()}…` : rawLabel;
  if (showHud) {
    await showHUD(`Sent to Lens: ${label}`);
  }
  return true;
}
