import { LaunchProps, Toast, closeMainWindow, open, showToast } from "@raycast/api";
import { isQuickNoteInstalled, quickNoteAppStoreUrl } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.NewNote }>) {
  try {
    if (!(await isQuickNoteInstalled())) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Quick Note is not installed",
        primaryAction: { title: "Get Quick Note", onAction: () => open(quickNoteAppStoreUrl) },
      });
      return;
    }

    const { title, content } = props.arguments;

    // encodeURIComponent rather than URLSearchParams: the latter encodes spaces as "+", which Quick Note keeps as a literal "+".
    const query = Object.entries({ title, content, source: "raycast" })
      .filter(([, value]) => value !== "")
      .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
      .join("&");

    await closeMainWindow({ clearRootSearch: true });
    await open(`quicknote://new-note?${query}`);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't create note",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
