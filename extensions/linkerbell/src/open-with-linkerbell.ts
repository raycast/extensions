import { closeMainWindow, LaunchProps, showHUD } from "@raycast/api";
import { callApi, ensureInstalled, resolveLink } from "./linkerbell";

/** Shows the LinkerBell picker for a link (argument, selection, clipboard or front browser tab). */
export default async function Command(props: LaunchProps<{ arguments: { url?: string } }>) {
  if (!(await ensureInstalled())) return;
  const url = await resolveLink(props.arguments.url);
  if (!url) {
    await showHUD("No link found: pass one, select one or copy one");
    return;
  }
  await closeMainWindow();
  await callApi("open", { url });
}
