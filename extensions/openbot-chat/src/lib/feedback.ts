import { showToast, Toast } from "@raycast/api";
import { describeIssue } from "./messages";
import { openReadme } from "./open-target";
import type { UserIssue } from "./types";

export async function showIssueToast(issue: UserIssue): Promise<void> {
  const copy = describeIssue(issue);
  await showToast({
    style: Toast.Style.Failure,
    title: copy.title,
    message: copy.message,
    primaryAction: copy.readmeAction
      ? {
          title: "Open README",
          onAction: (toast) => {
            void openReadme();
            void toast.hide();
          },
        }
      : undefined,
  });
}
