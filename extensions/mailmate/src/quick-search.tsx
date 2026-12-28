import { closeMainWindow, LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { quickSearchInMailMate } from "./lib/mailmate";

export default async function QuickSearch(props: LaunchProps<{ arguments: Arguments.QuickSearch }>) {
  try {
    await quickSearchInMailMate(props.arguments.query.trim());
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Could not search in MailMate" });
  }
}
