import { Toast, closeMainWindow, open, showHUD, showToast } from "@raycast/api";
import { ensureDefaultOffice, getActiveOffice, markUsed, switchOffice } from "./lib/busy";
import { Office, timelineUrl } from "./lib/config";

export default async function OpenMyProfile() {
  markUsed();
  let office: Office | undefined;
  let activeId: string | undefined;
  try {
    activeId = (await getActiveOffice())?.id;
  } catch (error) {
    // Offline or token problem: the default office comes from the saved list.
    console.error(error);
  }
  try {
    office = await ensureDefaultOffice(activeId);
  } catch (error) {
    console.error(error);
  }
  if (!office) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not find your default office",
      message: "Check your Busy login in the extension preferences and that you are online.",
    });
    return;
  }
  await closeMainWindow();
  try {
    await switchOffice(office);
  } catch (error) {
    // Open the profile anyway, as before.
    console.error(error);
  }
  await open(timelineUrl(office.id, office.myUserId));
  await showHUD(`Opened your profile in ${office.name}`);
}
