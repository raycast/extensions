import { closeMainWindow, LaunchProps, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { callApi, ensureInstalled, resolveLink } from "./linkerbell";

/** Shows the LinkerBell picker for a link (argument, selection, clipboard or front browser tab). */
export default async function Command(props: LaunchProps<{ arguments: Arguments.OpenWithLinkerbell }>) {
  try {
    if (!(await ensureInstalled())) return;
    const url = await resolveLink(props.arguments.url);
    if (!url) {
      await showHUD("No link found: pass one, select one or copy one");
      return;
    }
    await callApi("open", { url });
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "LinkerBell didn't open the link" });
  }
}
