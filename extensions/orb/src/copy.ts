import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { frontTab, type FrontTab } from "./orb";
import { problem, run } from "./run";

export async function copyFrontTab(format: (tab: { title: string | null; url: string }) => string, done: string) {
  try {
    const output = await run(frontTab);
    const title = problem(output, "");
    if (title) return void (await showToast({ style: Toast.Style.Failure, title }));
    const tab: FrontTab = JSON.parse(output);
    if (!tab.url) {
      await showToast({ style: Toast.Style.Failure, title: "The front tab has no address" });
      return;
    }
    await Clipboard.copy(format({ title: tab.title, url: tab.url }));
    await showHUD(done);
  } catch (error) {
    await showFailureToast(error, { title: "Could not read Orb's front tab" });
  }
}
