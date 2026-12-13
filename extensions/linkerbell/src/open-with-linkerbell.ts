import { closeMainWindow, LaunchProps, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { callApi, ensureInstalled, findLink } from "./linkerbell";

/** Shows the LinkerBell picker for a link (argument, selection, clipboard or front browser tab). */
export default async function Command(props: LaunchProps<{ arguments: Arguments.OpenWithLinkerbell }>) {
  try {
    if (!(await ensureInstalled())) return;
    const link = await findLink(props.arguments.url);
    if (!link) {
      await showHUD("No link found: pass one, select one or copy one");
      return;
    }
    // The front tab is already open, so LinkerBell would only jump back to it: ask for the picker instead.
    await callApi("open", { url: link.url, picker: link.frontTab ? "1" : undefined });
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "LinkerBell didn't open the link" });
  }
}
