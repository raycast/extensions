import { randomUUID } from "node:crypto";
import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { currentPage, type Page } from "./lib/here";
import { save } from "./lib/save";
import { inWords, openAction, sayWhyNot } from "./lib/say";
import { api } from "./lib/session";

/** Save the page in front, with nothing to fill in. */
export default async function SavePage() {
  let page: Page | null;
  try {
    page = await currentPage();
  } catch (error) {
    await sayWhyNot("Couldn't see the page you're on", error);
    return;
  }
  if (!page) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No page to save",
      message: "Open one in your browser first",
      primaryAction: {
        title: "Save Something Else",
        onAction: async () => {
          try {
            await launchCommand({ name: "save", type: LaunchType.UserInitiated });
          } catch (error) {
            await sayWhyNot("Couldn't open Save to Caute", error, "Check that it's turned on in Raycast's settings.");
          }
        },
      },
    });
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving to Caute", message: page.title });
  try {
    const saved = await save(api, { url: page.url }, {}, randomUUID());
    toast.style = Toast.Style.Success;
    toast.title = saved.duplicate ? "Already in Caute" : "Saved to Caute";
    toast.primaryAction = openAction(saved.id);
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Not saved";
    toast.message = inWords(error);
  }
}
