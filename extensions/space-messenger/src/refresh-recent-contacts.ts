import { environment, LaunchType, openCommandPreferences, showHUD, type LaunchProps } from "@raycast/api";
import { restoreSession } from "./auth";
import { syncRecentConversations } from "./conversation-sync";
import { readSavedConversations } from "./saved-conversations";
import { errorMessage } from "./webex";

const runTimeout = 60_000;

export default async function RefreshRecentContacts({
  launchContext,
}: LaunchProps<{ launchContext?: { openPreferences?: boolean } }>) {
  const userInitiated = environment.launchType === LaunchType.UserInitiated;
  if (userInitiated && launchContext?.openPreferences) {
    await openCommandPreferences();
    return;
  }

  const signal = AbortSignal.timeout(runTimeout);
  try {
    const session = await restoreSession(undefined, undefined, signal);
    if (!session) {
      if (userInitiated) await showHUD("Sign in to Webex to refresh recent contacts");
      return;
    }
    const saved = await readSavedConversations(session.person.id, signal);
    await syncRecentConversations(session.webex.createBackgroundClient(), session.person, saved, signal, {
      force: userInitiated,
    });
    if (userInitiated) await showHUD("Recent contacts refreshed");
  } catch (error) {
    // Background refresh is best-effort; the next scheduled run can retry.
    if (userInitiated) await showHUD(signal.aborted ? "Webex took too long to respond" : errorMessage(error));
  }
}
