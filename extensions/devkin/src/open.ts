import { getApplications, open, showHUD } from "@raycast/api";

const DEVKIN_BUNDLE_ID = "com.devkin.app";
const NOT_INSTALLED =
  "DevKin is not installed. Install it with `brew install --cask lsh2613/devkin/devkin` and open it once.";

async function isDevkinInstalled(): Promise<boolean> {
  const apps = await getApplications();
  return apps.some((app) => app.bundleId === DEVKIN_BUNDLE_ID);
}

export async function openDevkin(slug: string, title: string): Promise<void> {
  if (!(await isDevkinInstalled())) {
    await showHUD(NOT_INSTALLED);
    return;
  }
  try {
    await open(`devkin://${slug}`);
  } catch {
    await showHUD(NOT_INSTALLED);
    return;
  }
  await showHUD(`DevKin · ${title}`);
}
