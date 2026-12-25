import { getApplications } from "@raycast/api";

export async function getAmphetamine() {
  const apps = await getApplications();
  return apps.find((app) => app.bundleId === "com.if.Amphetamine");
}

export async function checkIfAmphetamineInstalled() {
  return Boolean(await getAmphetamine());
}

export const AMPHETAMINE_DOWNLOAD_URL = "https://apps.apple.com/br/app/amphetamine/id937984704";
