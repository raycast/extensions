import { getApplications, showToast, Toast } from "@raycast/api";

export async function checkOmniFocusInstalled() {
  const applications = await getApplications();
  // Match by app ID (e.g. com.omnigroup.OmniFocus4), so renamed or versioned app names are still found.
  const omnifocus = applications.find(
    (a) => a.bundleId?.startsWith("com.omnigroup.OmniFocus") || a.name.toLowerCase() === "omnifocus",
  );
  return !!omnifocus;
}

export async function showNotInstalledErrorFeedback() {
  // A toast rather than a HUD: a HUD closes Raycast, and the user would lose what they typed.
  await showToast({ style: Toast.Style.Failure, title: "OmniFocus is not installed" });
}
