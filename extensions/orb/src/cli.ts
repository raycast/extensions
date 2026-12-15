import { getApplications } from "@raycast/api";

export async function orbCli() {
  const app = (await getApplications()).find((a) => a.bundleId === "surf.orb.Orb");
  if (!app) throw new Error("Orb is not installed");
  return `${app.path}/Contents/MacOS/orb-cli`;
}
