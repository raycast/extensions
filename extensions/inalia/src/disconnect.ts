import { confirmAlert, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { logoutUsername } from "./api";
import { disconnect, storedSession } from "./auth";

export default async function logout() {
  try {
    const session = await storedSession();
    if (!session) return await showHUD("You’re not logged in to Inalia");

    // Local logout must also work offline and with expired credentials.
    const username = session.isExpired()
      ? undefined
      : await logoutUsername(session.accessToken).catch(() => undefined);
    const confirmed = await confirmAlert({
      title: "Log out of Inalia?",
      message: `${username ? `You’re logged in as @${username}.\n\n` : ""}This logs you out of Inalia commands and widgets on this Mac. Your Raycast AI connection won’t change.`,
      primaryAction: { title: "Log Out" },
    });
    if (!confirmed) return;

    const current = await storedSession();
    if (current && current.accessToken !== session.accessToken) {
      throw new Error("Your Inalia session changed. Run Log out of Inalia again.");
    }
    if (current) await disconnect();
    await showHUD(username ? `Logged out of Inalia · @${username}` : "Logged out of Inalia");
  } catch (error) {
    await showFailureToast(error, { title: "Could not log out of Inalia" });
  }
}
