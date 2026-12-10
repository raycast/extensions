export type CommandEntryState = "app_missing" | "ready" | "check_failed";

/** Checks the installed app for this command's channel. */
export async function checkCommandEntry(
  bundleId: string,
  getApplications: () => Promise<readonly { bundleId?: string }[]>,
): Promise<CommandEntryState> {
  try {
    const applications = await getApplications();
    return applications.some((application) => application.bundleId === bundleId) ? "ready" : "app_missing";
  } catch {
    return "check_failed";
  }
}
