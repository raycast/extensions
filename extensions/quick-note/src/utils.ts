import { getApplications } from "@raycast/api";

export const escaped = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

export const quickNoteBundleId = "com.kaunteya.quicknote";
export const quickNoteAppStoreUrl = "macappstore://apps.apple.com/app/id1472935217";

export async function isQuickNoteInstalled() {
  const applications = await getApplications();
  return applications.some((app) => app.bundleId === quickNoteBundleId);
}
